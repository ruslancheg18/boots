import {useEffect, useRef, type HTMLAttributes} from 'react';
import {StageEngine} from '../lib/StageEngine';
import {useBootTrailStore} from '../store/bootTrailStore';
import type {StageController} from '../lib/types';

/** Минимальный размер контейнера (ширина и высота), при котором stage живёт */
const MIN_STAGE_SIZE = 200;

interface BootTrailStageProps extends HTMLAttributes<HTMLDivElement> {
    id: string;
}

export function BootTrailStage({id, ...restWrapperProps}: BootTrailStageProps) {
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

        const mountEngine = () => {
            if (engineRef.current) return;
            // После глобального lock / unmount сессии не поднимаем stage заново
            if (useBootTrailStore.getState().isLocked || !useBootTrailStore.getState().isMounted) {
                return;
            }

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
        };

        const unmountEngine = () => {
            if (!engineRef.current) return;
            engineRef.current.destroy();
            engineRef.current = null;
            unregisterController(id);
        };

        const syncBySize = () => {
            const {width, height} = container.getBoundingClientRect();
            const largeEnough = width >= MIN_STAGE_SIZE && height >= MIN_STAGE_SIZE;
            if (largeEnough) {
                mountEngine();
            } else {
                unmountEngine();
            }
        };

        const ro = new ResizeObserver(() => {
            syncBySize();
        });
        ro.observe(container);
        syncBySize();

        return () => {
            ro.disconnect();
            unmountEngine();
        };
    }, [id, registerController, unregisterController]);

    return (
        <div ref={containerRef} {...restWrapperProps}>
            <canvas ref={canvasRef} />
        </div>
    );
}
