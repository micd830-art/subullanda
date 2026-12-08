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
    top?: number;
    eps?: number;
}
export declare const PROFILE: {
    readonly easy: {
        readonly b0: -5;
        readonly temp: 0;
        readonly buy: 0.45;
        readonly top: 0;
        readonly eps: 0;
    };
    readonly normal: {
        readonly b0: -4.5;
        readonly temp: 16;
        readonly buy: 0;
        readonly top: 12;
        readonly eps: 0.5;
    };
    readonly hard: {
        readonly b0: -2;
        readonly temp: 3;
        readonly buy: 0;
        readonly top: 5;
        readonly eps: 0.03;
    };
    readonly expert: {
        readonly b0: 2;
        readonly temp: 0.5;
        readonly buy: 0;
        readonly top: 4;
        readonly eps: 0;
    };
};
type Profile = {
    b0: number;
    temp: number;
    top: number;
    eps: number;
    rng: () => number;
};
export declare function sampleState(v: AIView, rng: () => number): State;
export declare const SEARCH_PLAN: {
    readonly expert: {
        readonly topK: 8;
        readonly samples: 8;
        readonly horizon: 3;
        readonly blend: 0.4;
    };
    readonly server: {
        readonly topK: 4;
        readonly samples: 2;
        readonly horizon: 2;
        readonly blend: 0.8;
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
