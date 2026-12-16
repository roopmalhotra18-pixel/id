import React, { useMemo } from 'react';

interface QrCodeMatrixProps {
  value: string;
  size?: number;
}

export const QrCodeMatrix: React.FC<QrCodeMatrixProps> = ({ value, size = 48 }) => {
  const cells = useMemo(() => {
    const gridCount = 13;
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    const grid: boolean[][] = Array.from({ length: gridCount }, () =>
      Array(gridCount).fill(false)
    );

    const placeFinder = (ox: number, oy: number) => {
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 5; x++) {
          const border = x === 0 || x === 4 || y === 0 || y === 4;
          const center = x === 2 && y === 2;
          grid[oy + y][ox + x] = border || center;
        }
      }
    };

    placeFinder(0, 0);
    placeFinder(gridCount - 5, 0);
    placeFinder(0, gridCount - 5);

    let state = hash >>> 0;
    for (let y = 0; y < gridCount; y++) {
      for (let x = 0; x < gridCount; x++) {
        const inTL = x < 6 && y < 6;
        const inTR = x >= gridCount - 6 && y < 6;
        const inBL = x < 6 && y >= gridCount - 6;
        if (inTL || inTR || inBL) continue;
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        grid[y][x] = (state & 1) === 1;
      }
    }
    return grid;
  }, [value]);

  return (
    <div
      className="bg-white p-1 rounded-[4px] border border-slate-200/80 inline-flex items-center justify-center shrink-0"
      style={{ width: size + 8, height: size + 8 }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${cells.length} ${cells.length}`}
        shapeRendering="crispEdges"
        aria-label="Identity verification QR matrix"
      >
        {cells.map((row, y) =>
          row.map((on, x) =>
            on ? (
              <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#0F172A" />
            ) : null
          )
        )}
      </svg>
    </div>
  );
};
