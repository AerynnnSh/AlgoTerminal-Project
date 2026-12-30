"use client";

import { useEffect, useState } from "react";
import { LineChart, Line, ResponsiveContainer, YAxis } from "recharts";

interface SparklineProps {
  data: number[];
  isPositive: boolean;
}

export default function Sparkline({ data, isPositive }: SparklineProps) {
  // Format data agar bisa dibaca Recharts
  const chartData = data.map((val, i) => ({ i, val }));
  const color = isPositive ? "#10b981" : "#f43f5e"; // Hijau atau Merah

  // Recharts mengukur container saat render; tunggu mount supaya SSR tidak
  // memunculkan peringatan width(-1).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="h-[40px] w-[100px] min-w-[100px]">
      {mounted && data.length > 1 ? (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            {/* Sembunyikan Axis agar bersih */}
            <YAxis domain={["dataMin", "dataMax"]} hide />
            <Line
              type="monotone"
              dataKey="val"
              stroke={color}
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="h-full w-full border-b border-dashed border-border/60" />
      )}
    </div>
  );
}
