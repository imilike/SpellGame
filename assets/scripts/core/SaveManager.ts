import { SaveData } from './UnitData';

const STORAGE_KEY = 'spell_game_pvz_g4_s1_save_v1';

export class SaveManager {
    private static _data: SaveData | null = null;

    public static load(): SaveData {
        if (this._data) return this._data;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                this._data = JSON.parse(raw) as SaveData;
                return this._data;
            }
        } catch (e) {
            console.warn('SaveManager load failed, resetting:', e);
        }
        return this.reset();
    }

    public static reset(): SaveData {
        const units: SaveData['units'] = {};
        for (let i = 1; i <= 10; i++) {
            units[i] = {
                unlocked: i === 1,
                stars: 0,
                bestAccuracy: 0,
            };
        }
        this._data = { units, totalStars: 0 };
        this.persist();
        return this._data;
    }

    public static recordResult(unitId: number, stars: number, accuracy: number): SaveData {
        const data = this.load();
        const cur = data.units[unitId] || { unlocked: true, stars: 0, bestAccuracy: 0 };
        cur.unlocked = true;
        cur.stars = Math.max(cur.stars, Math.min(3, Math.max(0, stars)));
        cur.bestAccuracy = Math.max(cur.bestAccuracy, Math.round(accuracy));
        data.units[unitId] = cur;

        // Unlock next unit if passed (>= 1 star)
        if (stars >= 1 && unitId < 10) {
            if (!data.units[unitId + 1]) {
                data.units[unitId + 1] = { unlocked: true, stars: 0, bestAccuracy: 0 };
            } else {
                data.units[unitId + 1].unlocked = true;
            }
        }

        data.totalStars = Object.values(data.units).reduce((sum, u) => sum + (u.stars || 0), 0);
        this.persist();
        return data;
    }

    private static persist(): void {
        try {
            if (this._data) {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(this._data));
            }
        } catch (e) {
            console.warn('SaveManager persist failed:', e);
        }
    }
}
