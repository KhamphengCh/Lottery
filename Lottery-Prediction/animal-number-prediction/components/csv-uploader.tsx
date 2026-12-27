"use client";

import React from "react"

import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Upload, FileText, Trash2 } from "lucide-react";

export interface CSVRow {
  col1: number;
  col2: number;
  col3: number;
  col4: number;
  col5: number;
  col6: number;
}

interface CSVUploaderProps {
  data: CSVRow[];
  onDataLoaded: (data: CSVRow[]) => void;
}

export function CSVUploader({ data, onDataLoaded }: CSVUploaderProps) {
  const handleFileUpload = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        const lines = text.trim().split("\n");
        
        const parsedData: CSVRow[] = [];
        
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          const values = line.split(",").map((v) => parseInt(v.trim(), 10));
          
          // Skip header row if it contains non-numeric values
          if (values.some(isNaN)) continue;
          
          if (values.length >= 6) {
            parsedData.push({
              col1: values[0],
              col2: values[1],
              col3: values[2],
              col4: values[3],
              col5: values[4],
              col6: values[5],
            });
          }
        }
        
        onDataLoaded(parsedData);
      };
      reader.readAsText(file);
    },
    [onDataLoaded]
  );

  const clearData = () => {
    onDataLoaded([]);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <FileText className="w-5 h-5" />
          CSV Data Upload
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <label className="flex-1">
            <input
              type="file"
              accept=".csv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <Button variant="outline" className="w-full bg-transparent" asChild>
              <span className="cursor-pointer">
                <Upload className="w-4 h-4 mr-2" />
                Upload CSV
              </span>
            </Button>
          </label>
          {data.length > 0 && (
            <Button variant="destructive" size="icon" onClick={clearData}>
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
        </div>

        {data.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Loaded {data.length} rows
            </p>
            <div className="max-h-40 overflow-auto rounded border">
              <table className="w-full text-xs">
                <thead className="bg-muted sticky top-0">
                  <tr>
                    <th className="p-2 text-left">#</th>
                    <th className="p-2">Col 1</th>
                    <th className="p-2">Col 2</th>
                    <th className="p-2">Col 3</th>
                    <th className="p-2">Col 4</th>
                    <th className="p-2 bg-amber-100 text-amber-800">Col 5</th>
                    <th className="p-2 bg-amber-100 text-amber-800">Col 6</th>
                  </tr>
                </thead>
                <tbody>
                  {data.slice(0, 10).map((row, idx) => (
                    <tr key={idx} className="border-t">
                      <td className="p-2 text-muted-foreground">{idx + 1}</td>
                      <td className="p-2 text-center">{row.col1}</td>
                      <td className="p-2 text-center">{row.col2}</td>
                      <td className="p-2 text-center">{row.col3}</td>
                      <td className="p-2 text-center">{row.col4}</td>
                      <td className="p-2 text-center font-bold bg-amber-50">
                        {row.col5}
                      </td>
                      <td className="p-2 text-center font-bold bg-amber-50">
                        {row.col6}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.length > 10 && (
                <p className="text-xs text-center text-muted-foreground p-2 bg-muted">
                  ... and {data.length - 10} more rows
                </p>
              )}
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Expected format: 6 columns of numbers. The last 2 columns (Col 5 & 6)
          will be used for animal prediction.
        </p>
      </CardContent>
    </Card>
  );
}
