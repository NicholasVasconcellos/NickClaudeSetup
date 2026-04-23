"use client";

import React, { useState } from "react";
import { getContextColor } from "./ContextBar";

export interface PhaseDonutData {
  phase: string;
  model?: string;
  tokensUsed: number;
  contextLimit: number;
  contextPercentage: number;
  cost?: number;
  subagentTokensIn?: number;
  subagentTokensOut?: number;
  subagentCount?: number;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

interface DonutProps {
  data: PhaseDonutData;
  size?: number;
}

export function PhaseTokenDonut({ data, size = 64 }: DonutProps) {
  const pct = Math.max(0, Math.min(100, data.contextPercentage));
  const color = getContextColor(pct);
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (pct / 100) * circumference;
  const [hover, setHover] = useState(false);

  const subagentCount = data.subagentCount ?? 0;
  const subagentTokens = (data.subagentTokensIn ?? 0) + (data.subagentTokensOut ?? 0);

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}
    >
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-tertiary)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeDasharray={`${dash} ${circumference}`}
            strokeLinecap="round"
            style={{ transition: "stroke-dasharray 0.4s ease" }}
          />
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: size <= 56 ? 11 : 13,
            fontWeight: 600,
            color: color,
          }}
        >
          {pct.toFixed(0)}%
        </div>
      </div>
      <div
        style={{
          fontSize: 10,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: "var(--text-muted)",
        }}
      >
        {data.phase}
      </div>
      <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>
        {formatTokens(data.tokensUsed)}
      </div>
      {data.cost !== undefined && data.cost > 0 && (
        <div style={{ fontSize: 10, color: "var(--text-muted)" }}>
          ${data.cost.toFixed(3)}
        </div>
      )}
      {hover && (
        <div
          style={{
            position: "absolute",
            bottom: "calc(100% + 6px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 10,
            minWidth: 220,
            padding: "10px 12px",
            backgroundColor: "var(--bg-tertiary)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            boxShadow: "0 6px 16px rgba(0,0,0,0.35)",
            fontSize: 11,
            color: "var(--text-primary)",
            whiteSpace: "nowrap",
            pointerEvents: "none",
          }}
        >
          <div style={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)", fontSize: 10, marginBottom: 6 }}>
            {data.phase}
          </div>
          {data.model && (
            <div style={{ color: "var(--text-secondary)", marginBottom: 6 }}>{data.model}</div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
            <span style={{ color: "var(--text-muted)" }}>Main agent</span>
            <span style={{ color }}>
              {formatTokens(data.tokensUsed)} / {formatTokens(data.contextLimit)} ({pct.toFixed(0)}%)
            </span>
          </div>
          {subagentCount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", gap: 14, marginTop: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>
                Subagents ({subagentCount})
              </span>
              <span style={{ color: "var(--text-secondary)" }}>
                {formatTokens(subagentTokens)}
              </span>
            </div>
          )}
          {data.cost !== undefined && data.cost > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", gap: 14, marginTop: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>Cost</span>
              <span style={{ color: "var(--text-secondary)" }}>${data.cost.toFixed(4)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface PhaseTokenDonutsProps {
  phases: PhaseDonutData[];
  totalCost?: number;
  totalTokens?: number;
  size?: number;
}

export default function PhaseTokenDonuts({ phases, totalCost, totalTokens, size = 64 }: PhaseTokenDonutsProps) {
  if (phases.length === 0 && (totalCost == null || totalCost === 0)) return null;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        gap: 16,
        padding: "10px 14px",
        backgroundColor: "var(--bg-tertiary)",
        border: "1px solid var(--border)",
        borderRadius: 6,
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 14,
          flex: 1,
          flexWrap: "wrap",
          alignItems: "flex-start",
        }}
      >
        {phases.length === 0 ? (
          <div style={{ fontSize: 11, color: "var(--text-muted)", alignSelf: "center" }}>
            No phase runs yet
          </div>
        ) : (
          phases.map((p, i) => <PhaseTokenDonut key={`${p.phase}-${i}`} data={p} size={size} />)
        )}
      </div>
      {(totalCost != null || totalTokens != null) && (
        <div
          style={{
            borderLeft: "1px solid var(--border)",
            paddingLeft: 16,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 6,
            minWidth: 110,
          }}
        >
          <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
            Task Total
          </div>
          {totalCost != null && (
            <div>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Cost</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>
                ${totalCost.toFixed(4)}
              </div>
            </div>
          )}
          {totalTokens != null && totalTokens > 0 && (
            <div>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Tokens</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>
                {formatTokens(totalTokens)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
