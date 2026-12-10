import React from "react";
import { Shape } from "react-konva";
import type Konva from "konva";

export const MIN_SHAPE_SIZE = 16;
export const TOKEN_NODE_NAME = "tabletop-token";
export const SHAPE_NODE_NAME = "tabletop-shape";
export const FOG_NODE_NAME = "tabletop-fog";
export const HANDLE_NODE_NAME = "tabletop-resize-handle";
export const HIDDEN_TOKEN_ACCENT = "#94a3b8";

export function hasAncestorName(
  node: Konva.Node | null | undefined,
  name: string
): boolean {
  let current: Konva.Node | null | undefined = node;
  while (current) {
    if (typeof current.hasName === "function" && current.hasName(name)) {
      return true;
    }
    current =
      typeof current.getParent === "function" ? current.getParent() : null;
  }
  return false;
}

export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace("#", "").trim();
  if (normalized.length === 3) {
    const r = parseInt(normalized[0] + normalized[0], 16);
    const g = parseInt(normalized[1] + normalized[1], 16);
    const b = parseInt(normalized[2] + normalized[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r},${g},${b},${alpha})`;
    }
  }
  if (normalized.length === 6) {
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r},${g},${b},${alpha})`;
    }
  }
  return `rgba(147,150,247,${alpha})`;
}

export function getHandleHitStrokeWidth(scale: number) {
  return Math.max(14, 14 / Math.max(scale, 0.35));
}

export const InfiniteGrid = React.memo<{
  viewport: { width: number; height: number };
  stageState: { scale: number; x: number; y: number };
  gridSize: number;
}>(function InfiniteGrid({ viewport, stageState, gridSize }) {
  const safeScale = Math.max(stageState.scale, 0.1);
  const worldLeft = (0 - stageState.x) / safeScale;
  const worldTop = (0 - stageState.y) / safeScale;
  const worldRight = (viewport.width - stageState.x) / safeScale;
  const worldBottom = (viewport.height - stageState.y) / safeScale;
  const startX = Math.floor(worldLeft / gridSize) * gridSize;
  const endX = Math.ceil(worldRight / gridSize) * gridSize;
  const startY = Math.floor(worldTop / gridSize) * gridSize;
  const endY = Math.ceil(worldBottom / gridSize) * gridSize;
  const lineWidth = 1 / Math.max(stageState.scale, 0.35);

  return (
    <Shape
      listening={false}
      perfectDrawEnabled={false}
      sceneFunc={(context) => {
        context.beginPath();
        for (let x = startX; x <= endX; x += gridSize) {
          context.moveTo(x, worldTop);
          context.lineTo(x, worldBottom);
        }
        for (let y = startY; y <= endY; y += gridSize) {
          context.moveTo(worldLeft, y);
          context.lineTo(worldRight, y);
        }
        context.strokeStyle = "rgba(176,188,204,0.065)";
        context.lineWidth = lineWidth;
        context.stroke();
      }}
    />
  );
});
