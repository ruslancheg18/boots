export type Point = { x: number; y: number };

export type Footprint = {
    x: number;
    y: number;
    angle: number;
    side: number;
    appearAt: number;
    age: number;
    life: number;
    state: 'waiting' | 'visible' | 'fading' | 'dead';
};

export type Star = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    decay: number;
    scale: number;
    rot: number;
    rotSpeed: number;
    color: string;
};

export type StageController = {
    startPath: () => void;
    isAnimating: () => boolean;
    hasStars: () => boolean;
    /** false, если контейнер слишком маленький */
    isActive: () => boolean;
    lock: () => void;
    destroy: () => void;
};
