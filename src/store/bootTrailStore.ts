import {create} from 'zustand';
import {MAX_CLICKS} from '../lib/assets';
import {rand} from '../lib/math';
import type {StageController} from '../lib/types';

type BootTrailState = {
    clicks: number;
    isLocked: boolean;
    isMounted: boolean;
    maxClicks: number;
};

type BootTrailActions = {
    registerController: (id: string, controller: StageController) => void;
    unregisterController: (id: string) => void;
    handleObjectClick: () => void;
    tryUnmount: () => void;
    resetSession: () => void;
};

type BootTrailStore = BootTrailState & BootTrailActions;

const controllers = new Map<string, StageController>();
let timerId: number | null = null;
let autoStarted = false;
let unmountIntervalId: number | null = null;

function clearTimer() {
    if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
    }
}

function clearUnmountInterval() {
    if (unmountIntervalId !== null) {
        window.clearInterval(unmountIntervalId);
        unmountIntervalId = null;
    }
}

function listControllers(): StageController[] {
    return [...controllers.values()];
}

function pickRandom(list: StageController[]): StageController {
    return list[Math.floor(Math.random() * list.length)];
}

function scheduleNext(get: () => BootTrailStore) {
    if (get().isLocked) return;
    clearTimer();
    const delay = rand(2500, 5000);
    timerId = window.setTimeout(() => {
        if (get().isLocked) return;
        const list = listControllers();
        if (!list.length) return;

        // Свободные и достаточно большие stage
        const free = list.filter((c) => !c.isAnimating() && c.isActive());
        if (free.length > 0) {
            pickRandom(free).startPath();
        }
        scheduleNext(get);
    }, delay);
}

function startUnmountWatcher(get: () => BootTrailStore) {
    clearUnmountInterval();
    unmountIntervalId = window.setInterval(() => {
        get().tryUnmount();
    }, 200);
}

export const useBootTrailStore = create<BootTrailStore>((set, get) => ({
    clicks: 0,
    isLocked: false,
    isMounted: true,
    maxClicks: MAX_CLICKS,

    registerController: (id, controller) => {
        controllers.set(id, controller);

        if (!autoStarted && !get().isLocked && controllers.size > 0) {
            autoStarted = true;
            const ready = listControllers().filter((c) => c.isActive());
            if (ready.length > 0) {
                pickRandom(ready).startPath();
            }
            scheduleNext(get);
        }
    },

    unregisterController: (id) => {
        controllers.delete(id);
    },

    handleObjectClick: () => {
        const {clicks, isLocked, maxClicks} = get();
        if (isLocked) return;

        const next = Math.min(clicks + 1, maxClicks);
        set({clicks: next});

        if (next >= maxClicks) {
            alert('С Новым Годом!');
            set({isLocked: true});
            clearTimer();
            for (const c of controllers.values()) {
                c.lock();
            }
            startUnmountWatcher(get);
            setTimeout(() => get().tryUnmount(), 0);
        }
    },

    tryUnmount: () => {
        if (!get().isLocked) return;
        const list = listControllers();
        const busy = list.some((c) => c.isAnimating() || c.hasStars());
        if (busy) return;

        for (const c of list) {
            c.destroy();
        }
        controllers.clear();
        clearTimer();
        clearUnmountInterval();
        autoStarted = false;
        set({isMounted: false});
    },

    resetSession: () => {
        clearTimer();
        clearUnmountInterval();
        for (const c of controllers.values()) {
            c.destroy();
        }
        controllers.clear();
        autoStarted = false;
        set({
            clicks: 0,
            isLocked: false,
            isMounted: true,
        });
    },
}));
