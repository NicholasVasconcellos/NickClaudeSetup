"use client";

import React from "react";
import type { BlockedNotification } from "@/hooks/useWebSocket";

interface NotificationsPanelProps {
  notifications: Map<number, BlockedNotification>;
  taskTitles: Map<number, string | undefined>;
  onUnblock: (taskId: number) => void;
  onSelectTask: (taskId: number) => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString();
  } catch {
    return "";
  }
}

export default function NotificationsPanel({ notifications, taskTitles, onUnblock, onSelectTask }: NotificationsPanelProps) {
  const entries = Array.from(notifications.values()).sort(
    (a, b) => (b.timestamp > a.timestamp ? 1 : -1),
  );

  if (entries.length === 0) return null;

  return (
    <div
      style={{
        backgroundColor: "var(--bg-secondary)",
        border: "1px solid #dc2626",
        borderRadius: 8,
        padding: 16,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 12,
        }}
      >
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            backgroundColor: "#dc2626",
            boxShadow: "0 0 6px #dc2626",
          }}
        />
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: "#dc2626",
          }}
        >
          Needs Attention ({entries.length})
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {entries.map((n) => {
          const title = taskTitles.get(n.taskId);
          return (
            <div
              key={n.taskId}
              style={{
                border: "1px solid var(--border)",
                borderLeft: "3px solid #dc2626",
                borderRadius: 4,
                padding: "10px 12px",
                fontSize: 12,
              }}
            >
              <div
                onClick={() => onSelectTask(n.taskId)}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginBottom: 6,
                  cursor: "pointer",
                }}
              >
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  #{n.taskId} {title ?? `Task ${n.taskId}`}
                </span>
                <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                  {formatTime(n.timestamp)}
                </span>
              </div>

              <div
                style={{
                  color: "var(--text-secondary)",
                  lineHeight: 1.5,
                  marginBottom: n.steps.length > 0 ? 8 : 0,
                  whiteSpace: "pre-wrap",
                }}
              >
                {n.reason}
              </div>

              {n.steps.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      color: "var(--text-muted)",
                      marginBottom: 4,
                    }}
                  >
                    What's Needed
                  </div>
                  <ol style={{ paddingLeft: 18, margin: 0, color: "var(--text-secondary)" }}>
                    {n.steps.map((step, i) => (
                      <li key={i} style={{ marginBottom: 2, lineHeight: 1.4 }}>
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                <button
                  onClick={() => onUnblock(n.taskId)}
                  style={{
                    background: "#22c55e20",
                    border: "1px solid #22c55e",
                    color: "#22c55e",
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "4px 10px",
                    borderRadius: 4,
                    cursor: "pointer",
                  }}
                >
                  Resume
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
