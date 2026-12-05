export const COLORS = ['white','blue','green','red','black'] as const;
export const TOKEN_COLORS = [...COLORS,'gold'] as const;
export type Color = typeof COLORS[number];
export type TokenColor = typeof TOKEN_COLORS[number];
export type Level = 1|2|3;
export type Gems = Record<Color,number>;
export type Tokens = Record<TokenColor,number>;
export const LEVELS = [1,2,3] as const;
export interface Card {readonly id:string; readonly level:Level; readonly bonus:Color; readonly prestige:number; readonly cost:Readonly<Gems>}
export interface Noble {readonly id:string; readonly prestige:3; readonly requirements:Readonly<Gems>}
export function gems(values:readonly number[]=[0,0,0,0,0]):Gems {return Object.fromEntries(COLORS.map((c,i)=>[c,values[i]])) as Gems;}
export function tokens(n=0,gold=0):Tokens {return {...gems([n,n,n,n,n]),gold};}
// Each row: prestige, white, blue, green, red, black. IDs follow the photo-verified transcription.
// https://github.com/anicolao/splendor/blob/main/data/verified_card_properties.csv
const rows: Record<Color, readonly string[]> = {
white:['003000 100400 000021 002002 031001 002201 001111 001211','200050 360000 200053 200142 100322 123030','400007 430036 303353 530007'],
blue:['000003 100040 010002 000202 001310 010220 010111 010121','205000 306000 253000 220014 102230 102303','470000 463003 330335 573000'],
green:['000030 100004 021000 002020 013100 001022 011011 011012','200500 300600 205300 242001 123002 130230','407000 436300 353033 507300'],
red:['030000 140000 002100 020020 010013 020102 011101 021101','200005 300060 230005 214200 120023 103023','400700 403630 335303 500730'],
black:['000300 104000 000210 020200 000131 022010 011110 012110','250000 300006 200530 201420 132200 130302','400070 400363 333530 500073']
};
export const CARDS: readonly Card[] = Object.freeze(COLORS.flatMap(bonus=>LEVELS.flatMap(level=>rows[bonus][level-1].split(' ').map((row,i)=>{
 const [prestige,...cost]=[...row].map(Number);
 return Object.freeze({id:`${bonus}-L${level}-${String(i+1).padStart(2,'0')}`,level,bonus,prestige,cost:Object.freeze(gems(cost))});
}))));
export const NOBLES: readonly Noble[] = Object.freeze([ '44000','04400','00440','00044','40004','33300','03330','00333','30033','33003' ].map((row,i)=>Object.freeze({id:`noble-${String(i+1).padStart(2,'0')}`,prestige:3 as const,requirements:Object.freeze(gems([...row].map(Number)))})));
const cardMap=new Map(CARDS.map(c=>[c.id,c])); const nobleMap=new Map(NOBLES.map(n=>[n.id,n]));
export function card(id:string):Card {const c=cardMap.get(id); if(!c) throw new Error(`Unknown card ${id}`);return c;}
export function noble(id:string):Noble {const n=nobleMap.get(id);if(!n) throw new Error(`Unknown noble ${id}`);return n;}
