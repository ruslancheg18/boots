import {
    BOOT_H,
    BOOT_SCALE,
    BOOT_SVG,
    BOOT_W,
    OBJECT_SIZE,
    STAR_COLOR,
    STAR_SIZE,
} from './assets';
import { catmullRom, lerp, rand } from './math';
import type { Footprint, Point, Star } from './types';

export type StageEngineOptions = {
    canvas: HTMLCanvasElement;
    container: HTMLElement;
    /** true, если сессия заблокирована (нет новых троп и кликов) */
    isLocked: () => boolean;
    onObjectClick: (mx: number, my: number) => void;
};

export class StageEngine {
    private canvas: HTMLCanvasElement;
    private container: HTMLElement;
    private ctx: CanvasRenderingContext2D;
    private isLocked: () => boolean;
    private onObjectClick: (mx: number, my: number) => void;

    private W = 0;
    private H = 0;
    private dpr = 1;

    private object = { x: 0, y: 0, size: OBJECT_SIZE, pulse: 0 };
    private isHovering = false;

    private pathPoints: Point[] = [];
    private footprints: Footprint[] = [];
    private stars: Star[] = [];
    private animTime = 0;
    private animating = false;

    private bootImg = new Image();
    private bootReady = false;
    private rafId = 0;
    private lastTime = 0;
    private destroyed = false;
    /** false, если контейнер меньше порога — тропы обрываются, новые не стартуют */
    private sizeOk = true;
    private onResize: () => void;
    private onMouseMove: (e: MouseEvent) => void;
    private onClick: (e: MouseEvent) => void;

    constructor(opts: StageEngineOptions) {
        this.canvas = opts.canvas;
        this.container = opts.container;
        const ctx = this.canvas.getContext('2d');
        if (!ctx) throw new Error('2d context unavailable');
        this.ctx = ctx;
        this.isLocked = opts.isLocked;
        this.onObjectClick = opts.onObjectClick;

        this.bootImg.onload = () => {
            this.bootReady = true;
        };
        this.bootImg.src =
            'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(BOOT_SVG);

        this.onResize = () => this.resize();
        this.onMouseMove = (e) => this.handleMouseMove(e);
        this.onClick = (e) => this.handleClick(e);

        window.addEventListener('resize', this.onResize);
        this.canvas.addEventListener('mousemove', this.onMouseMove);
        this.canvas.addEventListener('click', this.onClick);

        this.resize();
        this.lastTime = performance.now();
        this.rafId = requestAnimationFrame((t) => this.loop(t));
    }

    // ---------- public API ----------
    startPath(): void {
        if (this.destroyed || this.isLocked() || !this.sizeOk) return;
        this.pathPoints = this.generateWrappingPath();
        this.footprints = this.createFootprints(this.pathPoints);
        this.animTime = 0;
        this.animating = true;
        this.object.pulse = 0.6;
    }

    isAnimating(): boolean {
        return this.animating;
    }

    hasStars(): boolean {
        return this.stars.length > 0;
    }

    /** Можно ли принимать новые тропы (размер контейнера достаточен) */
    isActive(): boolean {
        return this.sizeOk && !this.destroyed;
    }

    /**
     * Вкл/выкл по размеру контейнера.
     * При false — резко обрывает тропу, клики/hover отключены, новые path не стартуют.
     */
    setActive(active: boolean): void {
        if (this.destroyed) return;
        if (this.sizeOk === active) return;
        this.sizeOk = active;
        if (!active) {
            this.abortPath();
            this.isHovering = false;
            this.canvas.style.cursor = 'default';
        }
    }

    /** Резко сбросить текущую тропу (без destroy) */
    abortPath(): void {
        this.animating = false;
        this.animTime = 0;
        this.pathPoints = [];
        this.footprints = [];
        // звёзды оставляем доигрывать — короткие и не зависят от размера path
    }

    lock(): void {
        // isLocked уже true в сторе; локально только сбрасываем UI
        this.isHovering = false;
        this.canvas.style.cursor = 'default';
    }

    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        cancelAnimationFrame(this.rafId);
        window.removeEventListener('resize', this.onResize);
        this.canvas.removeEventListener('mousemove', this.onMouseMove);
        this.canvas.removeEventListener('click', this.onClick);
        this.pathPoints = [];
        this.footprints = [];
        this.stars = [];
    }

    // ---------- layout ----------
    private resize(): void {
        const rect = this.container.getBoundingClientRect();
        this.dpr = window.devicePixelRatio || 1;
        this.W = rect.width;
        this.H = rect.height;
        this.canvas.width = this.W * this.dpr;
        this.canvas.height = this.H * this.dpr;
        this.canvas.style.width = `${this.W}px`;
        this.canvas.style.height = `${this.H}px`;
        this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.object.x = this.W / 2;
        this.object.y = this.H / 2;
    }

    // ---------- interaction ----------
    private isInsideObject(mx: number, my: number): boolean {
        const r = this.object.size / 2;
        const dx = mx - this.object.x;
        const dy = my - this.object.y;
        return dx * dx + dy * dy <= r * r;
    }

    private handleMouseMove(e: MouseEvent): void {
        if (this.destroyed || this.isLocked() || !this.sizeOk) {
            this.isHovering = false;
            this.canvas.style.cursor = 'default';
            return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        this.isHovering = this.isInsideObject(mx, my);
        this.canvas.style.cursor = this.isHovering ? 'pointer' : 'default';
    }

    private handleClick(e: MouseEvent): void {
        if (this.destroyed || this.isLocked() || !this.sizeOk) return;
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        if (this.isInsideObject(mx, my)) {
            this.spawnStars(mx, my);
            this.object.pulse = 1;
            this.onObjectClick(mx, my);
        }
    }

    private spawnStars(cx: number, cy: number): void {
        const count = 18 + Math.floor(Math.random() * 10);
        for (let i = 0; i < count; i++) {
            const angle = rand(0, Math.PI * 2);
            const speed = rand(80, 280);
            this.stars.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1,
                decay: rand(0.6, 1.3),
                scale: rand(0.5, 1.2),
                rot: rand(0, Math.PI * 2),
                rotSpeed: rand(-4, 4),
                color: STAR_COLOR,
            });
        }
    }

    // ---------- path ----------
    private generateWrappingPath(): Point[] {
        const cx = this.object.x;
        const cy = this.object.y;
        const R = this.object.size * 1.6 + 28;
        const { W, H } = this;

        const sideA = Math.floor(Math.random() * 4);
        let A: Point;
        if (sideA === 0) A = { x: rand(8, W - 8), y: 0 };
        else if (sideA === 1) A = { x: W, y: rand(8, H - 8) };
        else if (sideA === 2) A = { x: rand(8, W - 8), y: H };
        else A = { x: 0, y: rand(8, H - 8) };

        let sideB: number;
        do {
            sideB = Math.floor(Math.random() * 4);
        } while (sideB === sideA);
        let B: Point;
        if (sideB === 0) B = { x: rand(8, W - 8), y: 0 };
        else if (sideB === 1) B = { x: W, y: rand(8, H - 8) };
        else if (sideB === 2) B = { x: rand(8, W - 8), y: H };
        else B = { x: 0, y: rand(8, H - 8) };

        const entryAngle = Math.atan2(A.y - cy, A.x - cx);
        const exitAngle = Math.atan2(B.y - cy, B.x - cx);

        let sweep = exitAngle - entryAngle;
        const clockwise = Math.random() > 0.5;
        if (clockwise) {
            while (sweep <= 0) sweep += Math.PI * 2;
            while (sweep < Math.PI * 3) sweep += Math.PI * 2; // 1.5 круга
        } else {
            while (sweep >= 0) sweep -= Math.PI * 2;
            while (sweep > -Math.PI * 3) sweep -= Math.PI * 2;
        }

        const controls: Point[] = [];
        controls.push(A);

        const approachDist = Math.min(W, H) * 0.25;
        controls.push({
            x: cx + Math.cos(entryAngle) * (R + approachDist * 0.7),
            y: cy + Math.sin(entryAngle) * (R + approachDist * 0.7),
        });
        controls.push({
            x: cx + Math.cos(entryAngle) * (R + 18),
            y: cy + Math.sin(entryAngle) * (R + 18),
        });

        const stepsAround = 22;
        for (let i = 0; i <= stepsAround; i++) {
            const t = i / stepsAround;
            const ang = entryAngle + sweep * t;
            const radiusNoise = R + rand(-6, 12);
            controls.push({
                x: cx + Math.cos(ang) * radiusNoise,
                y: cy + Math.sin(ang) * radiusNoise,
            });
        }

        controls.push({
            x: cx + Math.cos(exitAngle) * (R + 18),
            y: cy + Math.sin(exitAngle) * (R + 18),
        });
        controls.push({
            x: cx + Math.cos(exitAngle) * (R + approachDist * 0.7),
            y: cy + Math.sin(exitAngle) * (R + approachDist * 0.7),
        });
        controls.push(B);

        const samples: Point[] = [];
        const segments = controls.length - 3;
        for (let i = 0; i < segments; i++) {
            const p0 = controls[Math.max(0, i)];
            const p1 = controls[i + 1];
            const p2 = controls[i + 2];
            const p3 = controls[Math.min(controls.length - 1, i + 3)];
            const detail = 16;
            for (let j = 0; j < detail; j++) {
                samples.push(catmullRom(p0, p1, p2, p3, j / detail));
            }
        }
        samples.push(controls[controls.length - 1]);
        return samples;
    }

    private createFootprints(points: Point[]): Footprint[] {
        const prints: Footprint[] = [];
        if (points.length < 2) return prints;

        let totalLen = 0;
        const lengths = [0];
        for (let i = 1; i < points.length; i++) {
            const d = Math.hypot(
                points[i].x - points[i - 1].x,
                points[i].y - points[i - 1].y
            );
            totalLen += d;
            lengths.push(totalLen);
        }
        const stepDist = 38;
        const bootHalf = Math.max(BOOT_W, BOOT_H) * BOOT_SCALE * 0.55;
        const endMargin = Math.max(stepDist * 1.1, bootHalf * 1.2);
        const usableLen = Math.max(0, totalLen - endMargin);
        const edgePad = Math.max(2, bootHalf * 0.35);

        let side = 0;
        let nextDist = stepDist * 0.4;

        for (let i = 1; i < points.length; i++) {
            while (nextDist <= lengths[i] && nextDist <= usableLen) {
                const segLen = lengths[i] - lengths[i - 1];
                const t = segLen > 0 ? (nextDist - lengths[i - 1]) / segLen : 0;
                const x = lerp(points[i - 1].x, points[i].x, t);
                const y = lerp(points[i - 1].y, points[i].y, t);
                const angle = Math.atan2(
                    points[i].y - points[i - 1].y,
                    points[i].x - points[i - 1].x
                );

                const offset = 10;
                const ox =
                    Math.cos(angle + Math.PI / 2) * offset * (side === 0 ? 1 : -1);
                const oy =
                    Math.sin(angle + Math.PI / 2) * offset * (side === 0 ? 1 : -1);
                const px = x + ox;
                const py = y + oy;

                if (
                    px >= edgePad &&
                    px <= this.W - edgePad &&
                    py >= edgePad &&
                    py <= this.H - edgePad
                ) {
                    prints.push({
                        x: px,
                        y: py,
                        angle,
                        side,
                        appearAt: nextDist / 55,
                        age: 0,
                        life: 1,
                        state: 'waiting',
                    });
                    side = 1 - side;
                }
                nextDist += stepDist;
            }
        }
        return prints;
    }

    // ---------- update / draw ----------
    private loop(now: number): void {
        if (this.destroyed) return;
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        this.update(dt);
        this.draw();
        this.rafId = requestAnimationFrame((t) => this.loop(t));
    }

    private update(dt: number): void {
        if (this.object.pulse > 0) {
            this.object.pulse = Math.max(0, this.object.pulse - dt * 2);
        }

        if (this.animating) {
            this.animTime += dt;
            let alive = 0;
            for (const fp of this.footprints) {
                if (fp.state === 'dead') continue;
                if (fp.state === 'waiting') {
                    if (this.animTime >= fp.appearAt) {
                        fp.state = 'visible';
                        fp.age = 0;
                    } else {
                        alive++;
                        continue;
                    }
                }
                fp.age += dt;
                // fade: ~1.2x faster than baseline
                const FADE_IN = 0.25;
                const HOLD = 1.4;
                const FADE_OUT = 0.9 / 1.2;
                if (fp.age < FADE_IN) {
                    fp.life = fp.age / FADE_IN;
                } else if (fp.age < FADE_IN + HOLD) {
                    fp.life = 1;
                } else if (fp.age < FADE_IN + HOLD + FADE_OUT) {
                    fp.life = 1 - (fp.age - FADE_IN - HOLD) / FADE_OUT;
                } else {
                    fp.life = 0;
                    fp.state = 'dead';
                    continue;
                }
                alive++;
            }
            if (alive === 0 && this.footprints.every((f) => f.state === 'dead')) {
                this.animating = false;
            }
        }

        for (let i = this.stars.length - 1; i >= 0; i--) {
            const s = this.stars[i];
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vy += 120 * dt;
            s.rot += s.rotSpeed * dt;
            s.life -= s.decay * dt;
            if (s.life <= 0) this.stars.splice(i, 1);
        }
    }

    private draw(): void {
        const { ctx, W, H } = this;
        ctx.clearRect(0, 0, W, H);

        if (this.bootReady) {
            for (const fp of this.footprints) {
                if (fp.state === 'waiting' || fp.state === 'dead' || fp.life <= 0) continue;
                ctx.save();
                ctx.globalAlpha = fp.life;
                ctx.translate(fp.x, fp.y);
                ctx.rotate(fp.angle + Math.PI / 2);
                if (fp.side === 1) ctx.scale(-1, 1);
                const w = BOOT_W * BOOT_SCALE;
                const h = BOOT_H * BOOT_SCALE;
                ctx.drawImage(this.bootImg, -w / 2, -h / 2, w, h);
                ctx.restore();
            }
        }

        for (const s of this.stars) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, s.life);
            ctx.translate(s.x, s.y);
            ctx.rotate(s.rot);
            const size = STAR_SIZE * s.scale;
            ctx.fillStyle = s.color;
            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
                const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
                const r = i === 0 ? size : size;
                const x = Math.cos(a) * r;
                const y = Math.sin(a) * r;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
                const a2 = a + Math.PI / 5;
                const r2 = size * 0.4;
                ctx.lineTo(Math.cos(a2) * r2, Math.sin(a2) * r2);
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        if (this.object.pulse > 0) {
            ctx.save();
            ctx.globalAlpha = this.object.pulse * 0.35;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(
                this.object.x,
                this.object.y,
                this.object.size / 2 + 6 + (1 - this.object.pulse) * 12,
                0,
                Math.PI * 2
            );
            ctx.stroke();
            ctx.restore();
        }
    }
}
