import { viewFor, type Action, type State } from './engine.js';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type AIView = ReturnType<typeof viewFor>;
export interface AIOptions {
    random?: () => number;
    samples?: number;
    horizon?: number;
    topK?: number;
    blend?: number;
    b0?: number;
    temp?: number;
}
export declare const PROFILE: {
    readonly easy: {
        readonly b0: -3;
        readonly temp: 0;
    };
    readonly normal: {
        readonly b0: -1.5;
        readonly temp: 0.8;
    };
    readonly hard: {
        readonly b0: 0;
        readonly temp: 2;
    };
    readonly expert: {
        readonly b0: 1.5;
        readonly temp: 0;
    };
};
type Profile = {
    b0: number;
    temp: number;
    rng: () => number;
};
export declare function sampleState(v: AIView, rng: () => number): State;
export declare const SEARCH_PLAN: {
    readonly hard: {
        readonly topK: 4;
        readonly samples: 3;
        readonly horizon: 2;
        readonly blend: 0.8;
    };
    readonly expert: {
        readonly topK: 4;
        readonly samples: 5;
        readonly horizon: 4;
        readonly blend: 0.5;
    };
    readonly expertMulti: {
        readonly topK: 5;
        readonly samples: 5;
        readonly horizon: 3;
        readonly blend: 0.6;
    };
};
export interface AISearch {
    version: number;
    me: string;
    v: AIView;
    rng: () => number;
    prof: Profile;
    cands: {
        a: Action;
        s: number;
    }[];
    sum: number[];
    n: number[];
    samples: number;
    horizon: number;
    blend: number;
    i: number;
    j: number;
    base: State | null;
    x: State | null;
    stop: number;
    moves: number;
    steps: number;
}
export declare function searchStart(v: AIView, difficulty: Difficulty, options?: AIOptions): AISearch | null;
export declare function searchStep(q: AISearch, budget?: number): boolean;
export declare function searchPick(q: AISearch): Action;
export declare function chooseAIAction(v: AIView, difficulty: Difficulty, options?: AIOptions): Action;
export {};
