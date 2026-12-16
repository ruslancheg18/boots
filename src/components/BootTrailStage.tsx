import { useEffect, useRef, type CSSProperties } from 'react';
import { StageEngine } from '../lib/StageEngine';
import { useBootTrailStore } from '../store/bootTrailStore';
import type { StageController } from '../lib/types';

type Props = {
    /** Уникальный id stage в сторе (Map key) */
    id: string;
    className?: string;
    style?: CSSProperties;
};

/**
 * Сам подписывается на стор: click / register; isLocked читает getState().
 * Снаружи достаточно: <BootTrailStage id="stage-1" className="..." />
 */
export function BootTrailStage({ id, className, style }: Props) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<StageEngine | null>(null);

    const handleObjectClick = useBootTrailStore((s) => s.handleObjectClick);
    const registerController = useBootTrailStore((s) => s.registerController);
    const unregisterController = useBootTrailStore((s) => s.unregisterController);

    const onClickRef = useRef(handleObjectClick);
    onClickRef.current = handleObjectClick;

    useEffect(() => {
        const container = containerRef.current;
        const canvas = canvasRef.current;
        if (!container || !canvas) return;

        const engine = new StageEngine({
            canvas,
            container,
            isLocked: () => useBootTrailStore.getState().isLocked,
            onObjectClick: () => onClickRef.current(),
        });
        engineRef.current = engine;

        const controller: StageController = {
            startPath: () => engine.startPath(),
            isAnimating: () => engine.isAnimating(),
            hasStars: () => engine.hasStars(),
            lock: () => engine.lock(),
            destroy: () => engine.destroy(),
        };

        registerController(id, controller);

        return () => {
            engine.destroy();
            engineRef.current = null;
            unregisterController(id);
        };
    }, [id, registerController, unregisterController]);

    return (
        <div
            ref={containerRef}
            className={className}
            style={{ position: 'relative', width: '100%', height: '100%', ...style }}
        >
            <canvas
                ref={canvasRef}
                style={{ display: 'block', width: '100%', height: '100%' }}
            />
        </div>
    );
}
