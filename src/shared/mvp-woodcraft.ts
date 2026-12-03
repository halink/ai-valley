export type MvpWoodcraftFixtureId = 'hall-table' | 'spice-rack' | 'window-lattice';

export interface MvpWoodcraftFixture {
 id: MvpWoodcraftFixtureId;
 name: string;
 condition: number;
 woodCost: number;
 workMinutes: number;
 repairedCount: number;
 lastRepairedAt: number | null;
 lastRepairedBy: string | null;
}

export interface MvpWoodcraftState {
 version: 1;
 buildingId: string;
 adoptedAt: number;
 fixtures: MvpWoodcraftFixture[];
 completedTotal: number;
}

export type MvpWoodcraftAction = {
 type: 'mvpWoodcraft';
 fixtureId: MvpWoodcraftFixtureId;
};

export interface MvpWoodcraftEventFact {
 fixtureId: MvpWoodcraftFixtureId;
 fixtureName: string;
 woodUsed: number;
 before: number;
 after: number;
}

export const MVP_WOODCRAFT_FIXTURE_IDS: readonly MvpWoodcraftFixtureId[] = Object.freeze([
 'hall-table',
 'spice-rack',
 'window-lattice',
]);

export const MVP_WOODCRAFT_FIXTURE_DEFAULTS: ReadonlyArray<Readonly<{
 id: MvpWoodcraftFixtureId;
 name: string;
 condition: number;
 woodCost: number;
 workMinutes: number;
}>> = Object.freeze([
 Object.freeze({ id: 'hall-table', name: '灶堂长案', condition: 52, woodCost: 2, workMinutes: 30 }),
 Object.freeze({ id: 'spice-rack', name: '青杉木架', condition: 45, woodCost: 2, workMinutes: 30 }),
 Object.freeze({ id: 'window-lattice', name: '北窗木棂', condition: 60, woodCost: 2, workMinutes: 30 }),
]);
