export declare const COLORS: readonly ["white", "blue", "green", "red", "black"];
export declare const TOKEN_COLORS: readonly ["white", "blue", "green", "red", "black", "gold"];
export type Color = typeof COLORS[number];
export type TokenColor = typeof TOKEN_COLORS[number];
export type Level = 1 | 2 | 3;
export type Gems = Record<Color, number>;
export type Tokens = Record<TokenColor, number>;
export declare const LEVELS: readonly [1, 2, 3];
export interface Card {
    readonly id: string;
    readonly level: Level;
    readonly bonus: Color;
    readonly prestige: number;
    readonly cost: Readonly<Gems>;
}
export interface Noble {
    readonly id: string;
    readonly prestige: 3;
    readonly requirements: Readonly<Gems>;
}
export declare function gems(values?: readonly number[]): Gems;
export declare function tokens(n?: number, gold?: number): Tokens;
export declare const CARDS: readonly Card[];
export declare const NOBLES: readonly Noble[];
export declare function card(id: string): Card;
export declare function noble(id: string): Noble;
