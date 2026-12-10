import React from "react";
import { Circle, Group, Text } from "react-konva";
import type { Character, TabletopToken } from "../../types";
import { clampTabletopCoordinate } from "../../services/tabletopModel";
import {
  hexToRgba,
  HIDDEN_TOKEN_ACCENT,
  TOKEN_NODE_NAME,
} from "./TabletopGridLayer";

export const TabletopTokenNode = React.memo<{
  token: TabletopToken;
  character?: Character;
  canMove: boolean;
  selected: boolean;
  onSelect: () => void;
  onMoveEnd: (position: { x: number; y: number }) => Promise<void>;
}>(function TabletopTokenNode({
  token,
  character,
  canMove,
  selected,
  onSelect,
  onMoveEnd,
}) {
  const label = token.label || character?.name || "角色";
  const baseAccent =
    character?.theme_color ||
    (character?.type === "monster"
      ? "#f43f5e"
      : character?.type === "npc"
        ? "#f59e0b"
        : "#9396f7");
  const accent = token.isHidden ? HIDDEN_TOKEN_ACCENT : baseAccent;

  return (
    <Group
      name={TOKEN_NODE_NAME}
      x={token.x}
      y={token.y}
      draggable={canMove}
      onMouseDown={(event) => {
        event.cancelBubble = true;
        onSelect();
      }}
      onTap={(event) => {
        event.cancelBubble = true;
        onSelect();
      }}
      onDragEnd={(event) => {
        event.cancelBubble = true;
        void onMoveEnd({
          x: clampTabletopCoordinate(event.target.x()),
          y: clampTabletopCoordinate(event.target.y()),
        });
      }}
      onMouseEnter={(event) => {
        const stage = event.target.getStage();
        if (stage) stage.container().style.cursor = canMove ? "grab" : "default";
      }}
      onMouseLeave={(event) => {
        const stage = event.target.getStage();
        if (stage) stage.container().style.cursor = "default";
      }}
    >
      {/* Expanded invisible hit area (Coyote Time / hitSlop) for easier dragging */}
      <Circle radius={31} fill="rgba(0,0,0,0.001)" />
      <Circle
        radius={26}
        fill={hexToRgba(accent, token.isHidden ? 0.08 : 0.16)}
        stroke={token.isHidden ? "rgba(148,163,184,0.36)" : undefined}
        strokeWidth={token.isHidden ? 1 : 0}
        dash={token.isHidden ? [4, 4] : undefined}
        listening={false}
      />
      <Circle
        radius={11}
        fill={hexToRgba(accent, token.isHidden ? 0.18 : 0.34)}
        listening={false}
      />
      <Circle
        radius={3.8}
        fill={token.isHidden ? "#cbd5e1" : "#ffffff"}
        shadowColor={accent}
        shadowOpacity={0.75}
        shadowBlur={10}
        listening={false}
      />
      {selected && (
        <Circle
          radius={33}
          stroke="rgba(199,210,254,0.82)"
          strokeWidth={1.2}
          dash={[5, 5]}
          listening={false}
        />
      )}
      <Text
        text={label}
        x={-54}
        y={31}
        width={108}
        align="center"
        fontSize={11}
        fontStyle="bold"
        fill={
          token.isHidden ? "rgba(148,163,184,0.82)" : "rgba(228,229,235,0.9)"
        }
        ellipsis
        listening={false}
      />
    </Group>
  );
});
