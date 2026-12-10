import React from "react";
import { Circle, Group, Rect, Text } from "react-konva";
import type { FogRegion } from "../../types";
import { clampTabletopCoordinate } from "../../services/tabletopModel";
import {
  FOG_NODE_NAME,
  getHandleHitStrokeWidth,
  HANDLE_NODE_NAME,
  hasAncestorName,
  MIN_SHAPE_SIZE,
} from "./TabletopGridLayer";

export const FogRegionNode = React.memo<{
  region: FogRegion;
  isKeeper: boolean;
  canEdit: boolean;
  selected: boolean;
  scale: number;
  onSelect: () => void;
  onUpdate?: (region: FogRegion) => Promise<void>;
}>(function FogRegionNode({
  region,
  isKeeper,
  canEdit,
  selected,
  scale,
  onSelect,
  onUpdate,
}) {
  const [x0, y0, w0, h0] = region.points;
  const [liveBox, setLiveBox] = React.useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  React.useEffect(() => {
    setLiveBox(null);
  }, [h0, region.id, w0, x0, y0]);

  const x = liveBox?.x ?? x0;
  const y = liveBox?.y ?? y0;
  const width = liveBox?.width ?? w0;
  const height = liveBox?.height ?? h0;
  const strokeWidth = (selected ? 1.8 : 1.2) / Math.max(scale, 0.35);
  const handleRadius = 6 / Math.max(scale, 0.45);
  const handleHitStroke = getHandleHitStrokeWidth(scale);

  return (
    <Group
      name={FOG_NODE_NAME}
      x={x}
      y={y}
      draggable={canEdit && Boolean(onUpdate)}
      listening={isKeeper}
      onMouseDown={(event) => {
        if (!canEdit) return;
        event.cancelBubble = true;
        onSelect();
      }}
      onTap={(event) => {
        if (!canEdit) return;
        event.cancelBubble = true;
        onSelect();
      }}
      onDragEnd={(event) => {
        if (hasAncestorName(event.target, HANDLE_NODE_NAME)) return;
        event.cancelBubble = true;
        void onUpdate?.({
          ...region,
          points: [
            clampTabletopCoordinate(event.target.x()),
            clampTabletopCoordinate(event.target.y()),
            width,
            height,
          ],
        });
      }}
    >
      <Rect
        width={width}
        height={height}
        cornerRadius={14}
        fill={
          isKeeper
            ? selected
              ? "rgba(20,24,35,0.68)"
              : "rgba(20,24,35,0.56)"
            : "rgba(30,35,48,0.98)"
        }
        stroke={
          isKeeper
            ? selected
              ? "rgba(199,210,254,0.92)"
              : "rgba(147,150,247,0.36)"
            : "rgba(36,42,56,0.95)"
        }
        strokeWidth={strokeWidth}
        dash={isKeeper ? [6, 5] : undefined}
      />
      {isKeeper && width >= 64 && height >= 30 && (
        <Text
          text={selected ? "已选中迷雾 · Delete 删除" : "迷雾遮蔽"}
          x={12}
          y={10}
          fontSize={11}
          fill={selected ? "#c7d2fe" : "rgba(176,188,204,0.68)"}
          listening={false}
        />
      )}
      {canEdit && selected && onUpdate && (
        <Circle
          name={HANDLE_NODE_NAME}
          x={width}
          y={height}
          radius={handleRadius}
          fill="#ffffff"
          stroke="#9396f7"
          strokeWidth={2 / Math.max(scale, 0.45)}
          hitStrokeWidth={handleHitStroke}
          draggable
          onMouseDown={(event) => {
            event.cancelBubble = true;
          }}
          onDragMove={(event) => {
            event.cancelBubble = true;
            setLiveBox({
              x,
              y,
              width: Math.max(MIN_SHAPE_SIZE, Math.round(event.target.x())),
              height: Math.max(MIN_SHAPE_SIZE, Math.round(event.target.y())),
            });
          }}
          onDragEnd={(event) => {
            event.cancelBubble = true;
            const nextW = Math.max(
              MIN_SHAPE_SIZE,
              Math.round(event.target.x())
            );
            const nextH = Math.max(
              MIN_SHAPE_SIZE,
              Math.round(event.target.y())
            );
            setLiveBox(null);
            void onUpdate({
              ...region,
              points: [x, y, nextW, nextH],
            });
          }}
        />
      )}
    </Group>
  );
});

export const BlueprintFogLayer = React.memo<{
  regions: FogRegion[];
  isKeeper: boolean;
  canEdit: boolean;
  selectedFogId: string | null;
  scale: number;
  onSelectFog: (fogId: string) => void;
  onUpdateFogRegion?: (region: FogRegion) => Promise<void>;
}>(function BlueprintFogLayer({
  regions,
  isKeeper,
  canEdit,
  selectedFogId,
  scale,
  onSelectFog,
  onUpdateFogRegion,
}) {
  if (regions.length === 0) return null;

  return (
    <>
      {regions.map((region) => (
        <FogRegionNode
          key={region.id}
          region={region}
          isKeeper={isKeeper}
          canEdit={canEdit}
          selected={selectedFogId === region.id}
          scale={scale}
          onSelect={() => onSelectFog(region.id)}
          onUpdate={onUpdateFogRegion}
        />
      ))}
    </>
  );
});
