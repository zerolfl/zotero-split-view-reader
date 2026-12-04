export interface OffsetRange {
  min: number;
  max: number;
}

export interface ToolbarOffsetLimits {
  X: OffsetRange;
  Y: OffsetRange;
}

export const DEFAULT_TOOLBAR_OFFSET_LIMITS: ToolbarOffsetLimits = {
  X: { min: -50, max: 50 },
  Y: { min: -50, max: 50 },
};

export function clampToolbarOffset(value: number, range: OffsetRange): number {
  return Math.max(
    range.min,
    Math.min(range.max, Number.isFinite(value) ? Math.trunc(value) : 0),
  );
}

export function calculateToolbarPosition(
  area: { left: number; top: number; width: number; height: number },
  anchor: number,
  size: { width: number; height: number },
  offsets: { X: number; Y: number },
) {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  const centerX = Math.max(
    area.left + width / 2,
    Math.min(area.left + area.width - width / 2, anchor),
  );
  const centerY = area.top + area.height / 2;
  const limits: ToolbarOffsetLimits = {
    X: {
      min: Math.ceil(((area.left + width / 2 - centerX) / area.width) * 100),
      max: Math.floor(
        ((area.left + area.width - width / 2 - centerX) / area.width) * 100,
      ),
    },
    Y: {
      min: Math.ceil((-((area.height - height) / 2) / area.height) * 100),
      max: Math.floor(((area.height - height) / 2 / area.height) * 100),
    },
  };
  return {
    left:
      centerX +
      (area.width * clampToolbarOffset(offsets.X, limits.X)) / 100 -
      width / 2,
    top:
      centerY -
      (area.height * clampToolbarOffset(offsets.Y, limits.Y)) / 100 -
      height / 2,
    limits,
  };
}
