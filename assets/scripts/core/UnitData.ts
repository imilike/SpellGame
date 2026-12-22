export interface WordItem {
    en: string;
    cn: string;
    phonetic: string;
    tier: 1 | 2 | 3;
    icon: string;
}

export interface PlantConfig {
    id: string;
    name: string;
    enName: string;
    cost: number;
    hp: number;
    cooldown: number;
    damage?: number;
    fireRate?: number;
    slowFactor?: number;
    shots?: number;
    splash?: number;
    unlockUnit: number;
    role: 'sun' | 'shooter' | 'tank' | 'ice' | 'bomb' | 'rowbomb' | 'splash';
    desc: string;
    img: string;
}

export interface ZombieConfig {
    name: string;
    hp: number;
    speed: number;
    damage: number;
    armor?: boolean;
    isBoss?: boolean;
    img: string;
}

export interface UnitConfig {
    id: number;
    unitCode: string;
    title: string;
    cnTitle: string;
    themeColor: string;
    lawnTint: string;
    quizModes: Array<'choice' | 'fill' | 'spell'>;
    totalZombies: number;
    zombiePool: string[];
    hasBoss?: boolean;
    unlockPlant: string;
    words: WordItem[];
}

export interface UnitProgress {
    unlocked: boolean;
    stars: number; // 0..3
    bestAccuracy: number; // 0..100
}

export interface SaveData {
    units: Record<number, UnitProgress>;
    totalStars: number;
}
