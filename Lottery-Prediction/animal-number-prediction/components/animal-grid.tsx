"use client";

import { animals, Animal } from "@/lib/animal-data";
import { Card, CardContent } from "@/components/ui/card";
import Image from "next/image";

interface AnimalGridProps {
  highlightedAnimal?: Animal | null;
}

export function AnimalGrid({ highlightedAnimal }: AnimalGridProps) {
  // Split animals into two groups for display
  const firstGroup = animals.filter((a) => a.id <= 20);
  const secondGroup = animals.filter((a) => a.id > 20);

  const renderAnimalCard = (animal: Animal) => (
    <Card
      key={animal.id}
      className={`transition-all duration-300 ${
        highlightedAnimal?.id === animal.id
          ? "ring-4 ring-amber-500 scale-105 shadow-lg bg-amber-50"
          : "hover:shadow-md"
      }`}
    >
      <CardContent className="p-2 text-center">
        <div className="space-y-1">
          <div className="flex justify-center gap-1 text-xs font-bold">
            {animal.numbers.map((num, idx) => (
              <span
                key={idx}
                className={`px-1.5 py-0.5 rounded ${
                  idx === 0
                    ? "bg-red-500 text-white"
                    : idx === 1
                    ? "bg-blue-500 text-white"
                    : "bg-green-600 text-white"
                }`}
              >
                {num.toString().padStart(2, "0")}
              </span>
            ))}
          </div>
          <p className="text-xs font-medium text-foreground truncate">
            {animal.thaiName}
          </p>
          <p className="text-[10px] text-muted-foreground">{animal.name}</p>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      {/* Reference Images */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="relative aspect-[4/3] rounded-lg overflow-hidden border">
          <Image
            src="/images/2.jpg"
            alt="Animal Chart 1-20"
            fill
            className="object-contain"
          />
        </div>
        <div className="relative aspect-[4/3] rounded-lg overflow-hidden border">
          <Image
            src="/images/1.jpg"
            alt="Animal Chart 21-40"
            fill
            className="object-contain"
          />
        </div>
      </div>

      {/* First Group: 1-20 */}
      <div>
        <h3 className="text-sm font-semibold mb-2 text-muted-foreground">
          Animals 01-20 (41-60, 81-00)
        </h3>
        <div className="grid grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2">
          {firstGroup.map(renderAnimalCard)}
        </div>
      </div>

      {/* Second Group: 21-40 */}
      <div>
        <h3 className="text-sm font-semibold mb-2 text-muted-foreground">
          Animals 21-40 (61-80)
        </h3>
        <div className="grid grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2">
          {secondGroup.map(renderAnimalCard)}
        </div>
      </div>
    </div>
  );
}
