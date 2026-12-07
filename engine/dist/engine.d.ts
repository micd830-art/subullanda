import { type Color, type Level, type Gems, type Tokens } from './data.js';
export type Reserved = {
    cardId: string;
    source: 'market' | 'deck';
};
export interface Player {
    id: string;
    name: string;
    tokens: Tokens;
    purchased: string[];
    reserved: Reserved[];
    nobles: string[];
}
export type Phase = 'action' | 'returnTokens' | 'chooseNoble' | 'finished';
export interface State {
    schema: 1;
    version: number;
    players: Player[];
    resigned?: string[];
    bank: Tokens;
    decks: Record<Level, string[]>;
    market: Record<Level, (string | null)[]>;
    nobles: string[];
    firstPlayer: number;
    currentPlayer: number;
    round: number;
    completedTurns: number;
    phase: Phase;
    finalRound: number | null;
    winners: string[];
    target?: number;
}
export type PrimaryAction = {
    type: 'takeDifferent';
    colors: Color[];
} | {
    type: 'takeDouble';
    color: Color;
} | {
    type: 'reserveMarket';
    cardId: string;
} | {
    type: 'reserveDeck';
    level: Level;
} | {
    type: 'buy';
    cardId: string;
    payment?: Partial<Tokens>;
} | {
    type: 'pass';
};
export type Action = PrimaryAction | {
    type: 'returnTokens';
    tokens: Partial<Tokens>;
} | {
    type: 'chooseNoble';
    nobleId: string;
} | {
    type: 'resign';
};
export interface Command {
    expectedVersion: number;
    action: Action;
}
export type Result = {
    ok: true;
    state: State;
} | {
    ok: false;
    code: string;
    message: string;
};
export declare const total: (t: Tokens) => number;
export declare const active: (s: State) => Player;
export declare const TARGETS: readonly [15, 18, 19, 20];
export declare const targetOf: (s: {
    target?: number;
}) => number;
export declare function createGame(players: readonly {
    id: string;
    name: string;
}[], options?: {
    firstPlayer?: number;
    random?: () => number;
    target?: number;
}): State;
export declare function bonuses(p: Player): Gems;
export declare function score(p: Player): number;
export declare function remainingCost(p: Player, cardId: string): Gems;
export declare function defaultPayment(p: Player, cardId: string): Tokens | null;
export declare function eligibleNobles(s: State, p?: Player): string[];
export declare const resignedIds: (s: {
    resigned?: readonly string[];
}) => readonly string[];
export declare function determineWinners(allPlayers: readonly Player[], resigned?: readonly string[]): string[];
export declare function isStalemate(s: State): boolean;
export declare function legalActions(s: State): Action[];
export declare function paymentOptions(p: Player, cardId: string): Tokens[];
export interface Standing {
    id: string;
    rank: number;
    resigned: boolean;
}
export declare function standings(s: {
    players: readonly Player[];
    resigned?: readonly string[];
}): Standing[];
export declare function applyCommand(state: State, actorId: string, raw: unknown): Result;
export declare function simulate(state: State, actorId: string, action: Action): State;
export declare function replay(start: State, moves: readonly {
    p: number;
    a: Action;
}[]): State;
export declare function viewFor(s: State, viewerId: string | null): {
    schema: 1;
    version: number;
    target: number;
    phase: Phase;
    round: number;
    completedTurns: number;
    firstPlayer: string;
    currentPlayer: string | null;
    finalRound: number | null;
    winners: string[];
    resigned: string[];
    bank: {
        white: number;
        blue: number;
        green: number;
        red: number;
        black: number;
        gold: number;
    };
    market: Record<Level, (string | null)[]>;
    deckCounts: {
        [k: string]: number;
    };
    nobles: string[];
    players: {
        id: string;
        name: string;
        tokens: {
            white: number;
            blue: number;
            green: number;
            red: number;
            black: number;
            gold: number;
        };
        purchased: string[];
        reserved: {
            level: Level;
            source: "market" | "deck";
            cardId: string | null;
        }[];
        nobles: string[];
        bonuses: Gems;
        score: number;
        resigned: boolean;
    }[];
    legalActions: Action[];
};
export declare function assertInvariants(s: State): void;
