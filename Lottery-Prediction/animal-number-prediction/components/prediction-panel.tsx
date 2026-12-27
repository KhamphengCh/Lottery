"use client";

import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { animals, Animal, mapToAnimal } from "@/lib/animal-data";
import { CSVRow } from "./csv-uploader";
import { TrendingUp, Target, BarChart3, Calendar } from "lucide-react";

interface PredictionPanelProps {
  data: CSVRow[];
  onPrediction: (animal: Animal | null) => void;
}

interface AnimalFrequency {
  animal: Animal;
  count: number;
  percentage: number;
  lastNumbers: number[];
}

interface DayPrediction {
  dayName: string;
  date: string;
  predictions: {
    animal: Animal;
    score: number;
    numbers: number[];
  }[];
}

// Get next occurrence of a specific day
function getNextDay(dayOfWeek: number): Date {
  const today = new Date();
  const currentDay = today.getDay();
  let daysUntil = dayOfWeek - currentDay;
  if (daysUntil <= 0) daysUntil += 7;
  const nextDay = new Date(today);
  nextDay.setDate(today.getDate() + daysUntil);
  return nextDay;
}

// Format date for display
function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function PredictionPanel({ data, onPrediction }: PredictionPanelProps) {
  const analysis = useMemo(() => {
    if (data.length === 0) return null;

    // Analyze col5 (last 2 digit - position 5)
    const col5Frequencies: Map<number, number> = new Map();
    const col6Frequencies: Map<number, number> = new Map();
    const animalFreq5: Map<number, { count: number; numbers: number[] }> = new Map();
    const animalFreq6: Map<number, { count: number; numbers: number[] }> = new Map();

    data.forEach((row) => {
      // Col 5 analysis
      const num5 = row.col5 % 100;
      col5Frequencies.set(num5, (col5Frequencies.get(num5) || 0) + 1);
      const animal5 = mapToAnimal(num5);
      if (animal5) {
        const existing5 = animalFreq5.get(animal5.id) || { count: 0, numbers: [] };
        existing5.count++;
        if (!existing5.numbers.includes(num5)) existing5.numbers.push(num5);
        animalFreq5.set(animal5.id, existing5);
      }

      // Col 6 analysis
      const num6 = row.col6 % 100;
      col6Frequencies.set(num6, (col6Frequencies.get(num6) || 0) + 1);
      const animal6 = mapToAnimal(num6);
      if (animal6) {
        const existing6 = animalFreq6.get(animal6.id) || { count: 0, numbers: [] };
        existing6.count++;
        if (!existing6.numbers.includes(num6)) existing6.numbers.push(num6);
        animalFreq6.set(animal6.id, existing6);
      }
    });

    // Convert to sorted arrays
    const sortedAnimalFreq5: AnimalFrequency[] = Array.from(animalFreq5.entries())
      .map(([id, { count, numbers }]) => ({
        animal: animals.find((a) => a.id === id)!,
        count,
        percentage: (count / data.length) * 100,
        lastNumbers: numbers,
      }))
      .sort((a, b) => b.count - a.count);

    const sortedAnimalFreq6: AnimalFrequency[] = Array.from(animalFreq6.entries())
      .map(([id, { count, numbers }]) => ({
        animal: animals.find((a) => a.id === id)!,
        count,
        percentage: (count / data.length) * 100,
        lastNumbers: numbers,
      }))
      .sort((a, b) => b.count - a.count);

    // Most recent patterns (last 5 rows)
    const recentPatterns = data.slice(-5).map((row) => ({
      col5: row.col5,
      col6: row.col6,
      animal5: mapToAnimal(row.col5 % 100),
      animal6: mapToAnimal(row.col6 % 100),
    }));

    // Combined scores for all animals
    const combinedScore: Map<number, number> = new Map();
    
    // Weight recent appearances more heavily
    recentPatterns.forEach((pattern, idx) => {
      const weight = idx + 1;
      if (pattern.animal5) {
        combinedScore.set(
          pattern.animal5.id,
          (combinedScore.get(pattern.animal5.id) || 0) + weight * 2
        );
      }
      if (pattern.animal6) {
        combinedScore.set(
          pattern.animal6.id,
          (combinedScore.get(pattern.animal6.id) || 0) + weight * 2
        );
      }
    });

    // Add frequency score
    sortedAnimalFreq5.forEach((item) => {
      combinedScore.set(
        item.animal.id,
        (combinedScore.get(item.animal.id) || 0) + item.count
      );
    });
    sortedAnimalFreq6.forEach((item) => {
      combinedScore.set(
        item.animal.id,
        (combinedScore.get(item.animal.id) || 0) + item.count
      );
    });

    // Sort all animals by score
    const sortedAnimals = Array.from(combinedScore.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id, score]) => ({
        animal: animals.find((a) => a.id === id)!,
        score,
        numbers: animals.find((a) => a.id === id)!.numbers,
      }))
      .filter((item) => item.animal);

    // Generate predictions for Monday (1), Wednesday (3), Friday (5)
    const dayPredictions: DayPrediction[] = [
      { dayOfWeek: 1, name: "Monday" },
      { dayOfWeek: 3, name: "Wednesday" },
      { dayOfWeek: 5, name: "Friday" },
    ].map(({ dayOfWeek, name }) => {
      const nextDate = getNextDay(dayOfWeek);
      
      // Use date as seed for slight variation in predictions per day
      const dateSeed = nextDate.getDate();
      
      // Create shuffled predictions based on date seed
      const shuffled = [...sortedAnimals].map((item, idx) => ({
        ...item,
        adjustedScore: item.score + ((dateSeed * (idx + 1)) % 5) - 2,
      }));
      shuffled.sort((a, b) => b.adjustedScore - a.adjustedScore);
      
      return {
        dayName: name,
        date: formatDate(nextDate),
        predictions: shuffled.slice(0, 5).map(({ animal, score, numbers }) => ({
          animal,
          score,
          numbers,
        })),
      };
    });

    const predictedAnimal = sortedAnimals[0]?.animal || null;

    return {
      col5Frequencies: sortedAnimalFreq5,
      col6Frequencies: sortedAnimalFreq6,
      recentPatterns,
      predictedAnimal,
      totalRows: data.length,
      dayPredictions,
      sortedAnimals,
    };
  }, [data]);

  // Update parent with prediction
  useMemo(() => {
    onPrediction(analysis?.predictedAnimal || null);
  }, [analysis?.predictedAnimal, onPrediction]);

  if (!analysis) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="w-5 h-5" />
            Prediction
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">
            Upload CSV data to see predictions
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Day-based Predictions */}
      <Card className="border-amber-500 border-2">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-amber-700">
            <Calendar className="w-5 h-5" />
            Predictions for Monday, Wednesday, Friday
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {analysis.dayPredictions.map((day) => (
              <div
                key={day.dayName}
                className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-lg p-4 border border-amber-200"
              >
                <div className="text-center mb-3">
                  <h3 className="font-bold text-amber-800 text-lg">{day.dayName}</h3>
                  <p className="text-xs text-amber-600">{day.date}</p>
                </div>
                <div className="space-y-2">
                  {day.predictions.map((pred, idx) => (
                    <div
                      key={pred.animal.id}
                      className={`flex items-center gap-2 p-2 rounded-md ${
                        idx === 0
                          ? "bg-amber-200 border border-amber-400"
                          : "bg-white/70"
                      }`}
                    >
                      <span
                        className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${
                          idx === 0
                            ? "bg-amber-500 text-white"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">
                          {pred.animal.thaiName}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {pred.animal.name}
                        </p>
                      </div>
                      <div className="flex gap-0.5">
                        {pred.numbers.slice(0, 2).map((num, nIdx) => (
                          <Badge
                            key={nIdx}
                            variant="secondary"
                            className="text-[10px] px-1 py-0 bg-amber-100 text-amber-800"
                          >
                            {num.toString().padStart(2, "0")}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Recent Patterns */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <TrendingUp className="w-4 h-4" />
            Recent Patterns (Last 5)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {analysis.recentPatterns.map((pattern, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 text-sm p-2 rounded bg-muted/50"
              >
                <span className="text-muted-foreground w-8">#{data.length - 4 + idx}</span>
                <Badge variant="outline">
                  {pattern.col5} - {pattern.animal5?.thaiName || "?"}
                </Badge>
                <Badge variant="outline">
                  {pattern.col6} - {pattern.animal6?.thaiName || "?"}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Top Animals by Frequency */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <BarChart3 className="w-4 h-4" />
            Top Animals by Frequency
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {analysis.sortedAnimals.slice(0, 10).map((item, idx) => (
              <div
                key={item.animal.id}
                className="flex items-center gap-3 p-2 rounded bg-muted/30"
              >
                <span className="text-lg font-bold text-muted-foreground w-6">
                  {idx + 1}
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{item.animal.thaiName}</span>
                    <span className="text-xs text-muted-foreground">
                      ({item.animal.name})
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 mt-1">
                    <div
                      className="bg-amber-500 h-2 rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          (item.score / (analysis.sortedAnimals[0]?.score || 1)) * 100,
                          100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
                <Badge variant="secondary">Score: {item.score}</Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
