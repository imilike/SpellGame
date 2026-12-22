import { UnitConfig, WordItem } from '../core/UnitData';

export interface QuizQuestion {
    mode: 'choice' | 'fill' | 'spell';
    word: WordItem;
    options?: WordItem[];
    maskedChars?: string[];
    missingIndices?: number[];
    letterBank?: string[];
}

export class QuizEngine {
    private unit: UnitConfig;
    private wrongQueue: WordItem[] = [];
    public totalAnswered = 0;
    public totalCorrect = 0;
    public combo = 0;

    constructor(unit: UnitConfig) {
        this.unit = unit;
    }

    public pickWord(progressRatio: number): WordItem {
        if (this.wrongQueue.length > 0 && Math.random() < 0.45) {
            return this.wrongQueue.shift()!;
        }
        // Early wave favors tier 1-2, late wave favors tier 2-3
        const maxTier = progressRatio < 0.3 ? 1 : progressRatio < 0.7 ? 2 : 3;
        const pool = this.unit.words.filter((w) => w.tier <= maxTier);
        const list = pool.length > 0 ? pool : this.unit.words;
        return list[Math.floor(Math.random() * list.length)];
    }

    public createQuestion(word: WordItem, forceMode?: 'choice' | 'fill' | 'spell'): QuizQuestion {
        const modes = this.unit.quizModes;
        let mode = forceMode || modes[Math.floor(Math.random() * modes.length)];
        if (word.en.length <= 2 && mode === 'fill') mode = 'choice';

        if (mode === 'choice') {
            const distractors = this.unit.words
                .filter((w) => w.en !== word.en)
                .sort(() => Math.random() - 0.5)
                .slice(0, 3);
            const options = [word, ...distractors].sort(() => Math.random() - 0.5);
            return { mode, word, options };
        }

        const letters = word.en.toLowerCase().split('');
        if (mode === 'fill') {
            const missingCount = letters.length >= 6 ? 2 : 1;
            const indices: number[] = [];
            while (indices.length < missingCount) {
                const idx = Math.floor(Math.random() * letters.length);
                if (!indices.includes(idx) && /[a-z]/.test(letters[idx])) {
                    indices.push(idx);
                }
            }
            indices.sort((a, b) => a - b);
            const masked = letters.map((ch, i) => (indices.includes(i) ? '_' : ch));
            const extra = 'aeioutrnslcpmdbhg'
                .split('')
                .filter((c) => !indices.some((idx) => letters[idx] === c))
                .sort(() => Math.random() - 0.5)
                .slice(0, 3);
            const bank = [...indices.map((i) => letters[i]), ...extra].sort(() => Math.random() - 0.5);
            return { mode, word, maskedChars: masked, missingIndices: indices, letterBank: bank };
        }

        // spell mode
        const bank = [...letters].sort(() => Math.random() - 0.5);
        return { mode: 'spell', word, letterBank: bank };
    }

    public recordAnswer(word: WordItem, correct: boolean): void {
        this.totalAnswered++;
        if (correct) {
            this.totalCorrect++;
            this.combo++;
        } else {
            this.combo = 0;
            if (!this.wrongQueue.some((w) => w.en === word.en)) {
                this.wrongQueue.push(word);
            }
        }
    }

    public getAccuracy(): number {
        if (this.totalAnswered === 0) return 100;
        return Math.round((this.totalCorrect / this.totalAnswered) * 100);
    }
}
