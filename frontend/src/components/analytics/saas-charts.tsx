"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function CandidateRubricTrendChart({
  data,
  rubricLabel,
}: {
  data: Array<{ date: string; overall_score: number; target_role: string }>;
  rubricLabel: string;
}) {
  if (!data || data.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-slate-400">
        No completed evaluations for rubric {rubricLabel} yet.
      </p>
    );
  }
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
          <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0f172a",
              borderColor: "#334155",
              color: "#f1f5f9",
              fontSize: "12px",
            }}
          />
          <Line
            type="monotone"
            dataKey="overall_score"
            name={`${rubricLabel} Score`}
            stroke="#38bdf8"
            strokeWidth={2}
            dot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AdminTimeSeriesChart({
  data,
  dataKey,
  secondaryKey,
  primaryName,
  secondaryName,
}: {
  data: Array<Record<string, unknown>>;
  dataKey: string;
  secondaryKey?: string;
  primaryName: string;
  secondaryName?: string;
}) {
  if (!data || data.length === 0) {
    return <p className="py-8 text-center text-xs text-slate-400">No telemetry points recorded yet.</p>;
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
          <YAxis stroke="#94a3b8" fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0f172a",
              borderColor: "#334155",
              color: "#f1f5f9",
              fontSize: "12px",
            }}
          />
          <Legend />
          <Area
            type="monotone"
            dataKey={dataKey}
            name={primaryName}
            stroke="#38bdf8"
            fill="#0284c7"
            fillOpacity={0.25}
          />
          {secondaryKey ? (
            <Area
              type="monotone"
              dataKey={secondaryKey}
              name={secondaryName || secondaryKey}
              stroke="#f87171"
              fill="#dc2626"
              fillOpacity={0.2}
            />
          ) : null}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AdminDistributionBarChart({
  data,
  categoryKey,
  valueKey,
  secondaryKey,
  valueName,
  secondaryName,
}: {
  data: Array<Record<string, unknown>>;
  categoryKey: string;
  valueKey: string;
  secondaryKey?: string;
  valueName: string;
  secondaryName?: string;
}) {
  if (!data || data.length === 0) {
    return <p className="py-8 text-center text-xs text-slate-400">No distribution records yet.</p>;
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey={categoryKey} stroke="#94a3b8" fontSize={11} />
          <YAxis stroke="#94a3b8" fontSize={11} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0f172a",
              borderColor: "#334155",
              color: "#f1f5f9",
              fontSize: "12px",
            }}
          />
          <Legend />
          <Bar dataKey={valueKey} name={valueName} fill="#38bdf8" radius={[4, 4, 0, 0]} />
          {secondaryKey ? (
            <Bar
              dataKey={secondaryKey}
              name={secondaryName || secondaryKey}
              fill="#34d399"
              radius={[4, 4, 0, 0]}
            />
          ) : null}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
