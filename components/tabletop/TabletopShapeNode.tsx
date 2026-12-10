import React from "react";
import { Circle, Group, Line, Rect, Text } from "react-konva";
import type Konva from "konva";
import type { TabletopShape } from "../../types";
import { clampTabletopCoordinate } from "../../services/tabletopModel";
import {
  getArrowHeadPoints,
  getCurvatureFromCurveMidpoint,
  getLineCurveControlPoint,
  sampleEllipsePoints,
  sampleQuadraticCurvePoints,
} from "./tabletopCanvasModel";
import {
  getHandleHitStrokeWidth,
  HANDLE_NODE_NAME,
  hasAncestorName,
  MIN_SHAPE_SIZE,
  SHAPE_NODE_NAME,
} from "./TabletopGridLayer";

export const ShapeNode = React.memo<{
  shape: TabletopShape;
  scale: number;
  dashed?: boolean;
  canEdit?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onUpdateShape?: (shape: TabletopShape) => Promise<void>;
}>(function ShapeNode({
  shape,
  scale,
  dashed,
  canEdit = false,
  selected = false,
  onSelect,
  onUpdateShape,
}) {
  const [liveBox, setLiveBox] = React.useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const liveBoxRef = React.useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const resizeAnchorRef = React.useRef<{
    fixedX: number;
    fixedY: number;
  } | null>(null);
  const [liveLine, setLiveLine] = React.useState<{
    points: [number, number, number, number];
    curvature: number;
  } | null>(null);

  React.useEffect(() => {
    liveBoxRef.current = null;
    setLiveBox(null);
    setLiveLine(null);
  }, [
    shape.curvature,
    shape.height,
    shape.id,
    shape.points,
    shape.width,
    shape.x,
    shape.y,
  ]);

  const x = liveBox?.x ?? shape.x;
  const y = liveBox?.y ?? shape.y;
  const width = liveBox?.width ?? shape.width;
  const height = liveBox?.height ?? shape.height;

  const isDashedStroke = Boolean(dashed || shape.dashed);
  const strokeColor = dashed
    ? shape.stroke
    : selected
      ? "rgba(199,210,254,0.96)"
      : "rgba(147,150,247,0.55)";
  const fillColor = dashed
    ? shape.fill
    : selected
      ? "rgba(147,150,247,0.09)"
      : "rgba(147,150,247,0.035)";
  const strokeWidth = selected ? 1.8 : 1.5;
  const handleRadius = 5.5 / Math.max(scale, 0.45);
  const handleStroke = 1.8 / Math.max(scale, 0.45);
  const handleHitStroke = getHandleHitStrokeWidth(scale);
  const lineHitStroke = Math.max(18, 18 / Math.max(scale, 0.35));

  const handleSelectDown = (
    event: Konva.KonvaEventObject<MouseEvent | TouchEvent>
  ) => {
    if (dashed || !canEdit) return;
    event.cancelBubble = true;
    onSelect?.();
  };

  const handleDragEnd = (event: Konva.KonvaEventObject<DragEvent>) => {
    if (hasAncestorName(event.target, HANDLE_NODE_NAME)) return;
    event.cancelBubble = true;
    void onUpdateShape?.({
      ...shape,
      x: clampTabletopCoordinate(event.target.x()),
      y: clampTabletopCoordinate(event.target.y()),
    });
  };

  if (shape.kind === "text") {
    return (
      <Group
        name={SHAPE_NODE_NAME}
        x={x}
        y={y}
        draggable={canEdit}
        onMouseDown={handleSelectDown}
        onTap={handleSelectDown}
        onDragEnd={handleDragEnd}
      >
        {selected && (
          <Rect
            x={-8}
            y={-5}
            width={width + 16}
            height={height + 8}
            cornerRadius={6}
            stroke="rgba(199,210,254,0.85)"
            strokeWidth={1.2}
            dash={[5, 4]}
            fill="rgba(147,150,247,0.08)"
          />
        )}
        <Text
          text={shape.text || "区域标注"}
          width={width}
          height={height}
          fontSize={16}
          fontStyle="bold"
          fill="#e4e5eb"
          letterSpacing={0.5}
        />
      </Group>
    );
  }

  if (shape.kind === "line") {
    const rawPts = shape.points || [0, 0, width, height];
    const pts: [number, number, number, number] = liveLine?.points || [
      rawPts[0] ?? 0,
      rawPts[1] ?? 0,
      rawPts[2] ?? width,
      rawPts[3] ?? height,
    ];
    const curvature = liveLine?.curvature ?? shape.curvature ?? 0;
    const [x1, y1, x2, y2] = pts;
    const { cx, cy, apexX, apexY } = getLineCurveControlPoint(
      x1,
      y1,
      x2,
      y2,
      curvature
    );
    const curvePoints =
      Math.abs(curvature) < 1
        ? [x1, y1, x2, y2]
        : sampleQuadraticCurvePoints(x1, y1, cx, cy, x2, y2, 28);
    const arrowPoints = shape.arrowEnd
      ? getArrowHeadPoints(cx, cy, x2, y2, 12)
      : null;

    const commitLineUpdate = (
      nextPts: [number, number, number, number],
      nextCurvature: number
    ) => {
      setLiveLine(null);
      void onUpdateShape?.({
        ...shape,
        points: nextPts,
        curvature: nextCurvature,
        width: Math.max(1, Math.abs(nextPts[2] - nextPts[0])),
        height: Math.max(1, Math.abs(nextPts[3] - nextPts[1])),
      });
    };

    return (
      <Group
        name={SHAPE_NODE_NAME}
        x={x}
        y={y}
        draggable={canEdit}
        onMouseDown={handleSelectDown}
        onTap={handleSelectDown}
        onDragEnd={handleDragEnd}
      >
        <Line
          points={curvePoints}
          stroke={strokeColor}
          strokeWidth={selected ? 2.2 : 1.7}
          hitStrokeWidth={lineHitStroke}
          lineCap="round"
          lineJoin="round"
          dash={isDashedStroke ? [7, 5] : undefined}
        />
        {arrowPoints && (
          <Line
            points={arrowPoints}
            stroke={strokeColor}
            strokeWidth={selected ? 2.2 : 1.7}
            lineCap="round"
            lineJoin="round"
            listening={false}
          />
        )}

        {canEdit && selected && !dashed && (
          <>
            {Math.abs(curvature) >= 2 && (
              <Line
                points={[(x1 + x2) / 2, (y1 + y2) / 2, apexX, apexY]}
                stroke="rgba(147,150,247,0.35)"
                strokeWidth={1 / Math.max(scale, 0.45)}
                dash={[3, 3]}
                listening={false}
              />
            )}

            <Circle
              name={HANDLE_NODE_NAME}
              x={x1}
              y={y1}
              radius={handleRadius}
              fill="#ffffff"
              stroke="#9396f7"
              strokeWidth={handleStroke}
              hitStrokeWidth={handleHitStroke}
              draggable
              onMouseDown={(event) => {
                event.cancelBubble = true;
              }}
              onDragMove={(event) => {
                event.cancelBubble = true;
                setLiveLine({
                  points: [
                    Math.round(event.target.x()),
                    Math.round(event.target.y()),
                    x2,
                    y2,
                  ],
                  curvature,
                });
              }}
              onDragEnd={(event) => {
                event.cancelBubble = true;
                commitLineUpdate(
                  [
                    Math.round(event.target.x()),
                    Math.round(event.target.y()),
                    x2,
                    y2,
                  ],
                  curvature
                );
              }}
            />

            <Circle
              name={HANDLE_NODE_NAME}
              x={x2}
              y={y2}
              radius={handleRadius}
              fill="#ffffff"
              stroke="#9396f7"
              strokeWidth={handleStroke}
              hitStrokeWidth={handleHitStroke}
              draggable
              onMouseDown={(event) => {
                event.cancelBubble = true;
              }}
              onDragMove={(event) => {
                event.cancelBubble = true;
                setLiveLine({
                  points: [
                    x1,
                    y1,
                    Math.round(event.target.x()),
                    Math.round(event.target.y()),
                  ],
                  curvature,
                });
              }}
              onDragEnd={(event) => {
                event.cancelBubble = true;
                commitLineUpdate(
                  [
                    x1,
                    y1,
                    Math.round(event.target.x()),
                    Math.round(event.target.y()),
                  ],
                  curvature
                );
              }}
            />

            <Circle
              name={HANDLE_NODE_NAME}
              x={apexX}
              y={apexY}
              radius={handleRadius * 1.15}
              fill="#9396f7"
              stroke="#ffffff"
              strokeWidth={handleStroke}
              hitStrokeWidth={handleHitStroke}
              draggable
              onMouseDown={(event) => {
                event.cancelBubble = true;
              }}
              onMouseEnter={(event) => {
                const stage = event.target.getStage();
                if (stage) stage.container().style.cursor = "grab";
              }}
              onMouseLeave={(event) => {
                const stage = event.target.getStage();
                if (stage) stage.container().style.cursor = "default";
              }}
              onDragMove={(event) => {
                event.cancelBubble = true;
                const nextCurve = getCurvatureFromCurveMidpoint(
                  x1,
                  y1,
                  x2,
                  y2,
                  event.target.x(),
                  event.target.y()
                );
                setLiveLine({ points: pts, curvature: nextCurve });
              }}
              onDragEnd={(event) => {
                event.cancelBubble = true;
                const nextCurve = getCurvatureFromCurveMidpoint(
                  x1,
                  y1,
                  x2,
                  y2,
                  event.target.x(),
                  event.target.y()
                );
                commitLineUpdate(pts, nextCurve);
              }}
            />
          </>
        )}
      </Group>
    );
  }

  const cornerHandles =
    canEdit && selected && !dashed
      ? (
          [
            { id: "nw", hx: 0, hy: 0, cursor: "nwse-resize" },
            { id: "ne", hx: width, hy: 0, cursor: "nesw-resize" },
            { id: "sw", hx: 0, hy: height, cursor: "nesw-resize" },
            { id: "se", hx: width, hy: height, cursor: "nwse-resize" },
          ] as const
        ).map((corner) => (
          <Circle
            key={corner.id}
            name={HANDLE_NODE_NAME}
            x={corner.hx}
            y={corner.hy}
            radius={handleRadius}
            fill="#ffffff"
            stroke="#9396f7"
            strokeWidth={handleStroke}
            hitStrokeWidth={handleHitStroke}
            draggable
            onMouseDown={(event) => {
              event.cancelBubble = true;
            }}
            onMouseEnter={(event) => {
              const stage = event.target.getStage();
              if (stage) stage.container().style.cursor = corner.cursor;
            }}
            onMouseLeave={(event) => {
              const stage = event.target.getStage();
              if (stage) stage.container().style.cursor = "default";
            }}
            onDragStart={(event) => {
              event.cancelBubble = true;
              const fixedX =
                corner.id === "nw" || corner.id === "sw" ? x + width : x;
              const fixedY =
                corner.id === "nw" || corner.id === "ne" ? y + height : y;
              resizeAnchorRef.current = { fixedX, fixedY };
            }}
            onDragMove={(event) => {
              event.cancelBubble = true;
              const stage = event.target.getStage();
              const pointer = stage?.getPointerPosition();
              const anchor = resizeAnchorRef.current;
              if (!stage || !pointer || !anchor) return;
              const worldPoint = stage
                .getAbsoluteTransform()
                .copy()
                .invert()
                .point(pointer);
              const nextBox = {
                x: Math.round(Math.min(anchor.fixedX, worldPoint.x)),
                y: Math.round(Math.min(anchor.fixedY, worldPoint.y)),
                width: Math.max(
                  MIN_SHAPE_SIZE,
                  Math.round(Math.abs(worldPoint.x - anchor.fixedX))
                ),
                height: Math.max(
                  MIN_SHAPE_SIZE,
                  Math.round(Math.abs(worldPoint.y - anchor.fixedY))
                ),
              };
              liveBoxRef.current = nextBox;
              setLiveBox(nextBox);
            }}
            onDragEnd={(event) => {
              event.cancelBubble = true;
              const finalBox = liveBoxRef.current || { x, y, width, height };
              resizeAnchorRef.current = null;
              liveBoxRef.current = null;
              setLiveBox(null);
              void onUpdateShape?.({
                ...shape,
                x: clampTabletopCoordinate(finalBox.x),
                y: clampTabletopCoordinate(finalBox.y),
                width: Math.max(MIN_SHAPE_SIZE, Math.round(finalBox.width)),
                height: Math.max(MIN_SHAPE_SIZE, Math.round(finalBox.height)),
              });
            }}
          />
        ))
      : null;

  if (shape.kind === "circle") {
    const ellipsePoints = sampleEllipsePoints(
      width / 2,
      height / 2,
      width / 2,
      height / 2,
      64
    );

    return (
      <Group
        name={SHAPE_NODE_NAME}
        x={x}
        y={y}
        draggable={canEdit}
        onMouseDown={handleSelectDown}
        onTap={handleSelectDown}
        onDragEnd={handleDragEnd}
      >
        {selected && !dashed && (
          <Rect
            width={width}
            height={height}
            stroke="rgba(147,150,247,0.28)"
            strokeWidth={1 / Math.max(scale, 0.45)}
            dash={[4, 4]}
            listening={false}
          />
        )}
        <Line
          points={ellipsePoints}
          closed
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          hitStrokeWidth={16}
          dash={isDashedStroke ? [7, 5] : undefined}
        />
        {cornerHandles}
      </Group>
    );
  }

  const maxRadius = Math.floor(Math.min(width, height) / 2);
  const resolvedRadius = Math.min(
    maxRadius,
    shape.cornerRadius ?? Math.min(28, Math.round(Math.min(width, height) * 0.22))
  );

  return (
    <Group
      name={SHAPE_NODE_NAME}
      x={x}
      y={y}
      draggable={canEdit}
      onMouseDown={handleSelectDown}
      onTap={handleSelectDown}
      onDragEnd={handleDragEnd}
    >
      <Rect
        width={width}
        height={height}
        cornerRadius={resolvedRadius}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        hitStrokeWidth={16}
        dash={isDashedStroke ? [7, 5] : undefined}
      />
      {cornerHandles}
    </Group>
  );
});
