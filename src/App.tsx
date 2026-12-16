import {useEffect} from 'react';
import {BootTrailStage} from './components/BootTrailStage';
import {useBootTrailStore} from './store/bootTrailStore';
import './App.css';

/** Соседний компонент: подписка только на clicks из zustand */
function SidePanel() {
    const clicks = useBootTrailStore((s) => s.clicks);
    const maxClicks = useBootTrailStore((s) => s.maxClicks);
    const done = clicks >= maxClicks;

    return (
        <div className="side-panel">
            Кликов: {clicks} / {maxClicks}
            {done && <div className="done">Достигнуто! С Новым Годом!</div>}
        </div>
    );
}

export default function App() {
    const isMounted = useBootTrailStore((s) => s.isMounted);
    const resetSession = useBootTrailStore((s) => s.resetSession);

    useEffect(() => {
        return () => {
            resetSession();
        };
    }, [resetSession]);

    if (!isMounted) {
        return null;
    }

    return (
        <div className="app">
            <SidePanel/>

            <BootTrailStage id="stage-1" className="stage stage-1"/>
            <BootTrailStage id="stage-2" className="stage stage-2"/>
            <BootTrailStage id="stage-3" className="stage stage-3"/>

            <div className="hint">
                Анимация случайно запускается в одном из блоков
                <br/>
                <strong>
                    Клик по центру — звёздочки; на 5-м клике — «С Новым Годом!»
                </strong>
            </div>
        </div>
    );
}
