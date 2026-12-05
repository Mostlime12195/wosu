import type { Game } from '../../app/Game';
import type { GameplayMechanics, ScoringMode } from '../../gameplay/scoring/mechanics';
import type { HudVisibility, KeyOverlayStyle } from '../../settings/Settings';
import { buttonRow, checkboxRow, dropdownRow, mult, pct, sliderRow } from './rows';
import type { SectionDef } from './types';

export function gameplaySection(game: Game): SectionDef {
    const s = game.settings;
    return {
        id: 'gameplay',
        title: 'Gameplay',
        icon: 'circlePlay',
        subsections: [
            {
                title: 'Background',
                rows: [
                    sliderRow('Background dim', s.backgroundDim, pct, { keywords: 'dark' }),
                    sliderRow('Background blur', s.backgroundBlur, pct),
                ],
            },
            {
                title: 'Hit objects',
                rows: [
                    checkboxRow('Snaking sliders in', s.snakingIn, { keywords: 'slider snake' }),
                    checkboxRow('Snaking sliders out', s.snakingOut, { keywords: 'slider snake' }),
                    checkboxRow('Instant fade hit circles', s.instafadeCircles, {
                        description: 'Hit circles and slider head, repeat and tail circles disappear the moment they are hit, with no expand-and-fade (instafade). Judgements and hit lighting still show unless turned off here.',
                        keywords: 'instafade instant fade hitcircle explode animation',
                    }),
                    checkboxRow('Instant fade sliders', s.instafadeSliders, {
                        description: 'The whole slider disappears the moment it ends instead of fading out.',
                        keywords: 'instafade instant fade slider body animation',
                    }),
                    checkboxRow('Hit lighting', s.hitLighting, { keywords: 'glow flash' }),
                    checkboxRow('Hide combo numbers', s.hideNumbers),
                    checkboxRow('Hide "Great" judgements', s.hideGreat, { keywords: '300' }),
                    checkboxRow('Hide follow points', s.hideFollowPoints, { keywords: 'connecting lines' }),
                    checkboxRow('Combo bursts', s.comboBursts, {
                        description: "osu!stable's combo milestone art and sounds (30x, 60x, 100x, then every 50), when your skin or the beatmap has them.",
                        keywords: 'comboburst milestone pippi',
                    }),
                    checkboxRow('Kiai flashes on hit objects', s.kiaiFlash, {
                        description: "wosu!'s default skin: lazer's default-skin flash on circles every beat of a kiai section. Imported osu! skins always flash like osu!stable.",
                        keywords: 'beat pulse flash kiai',
                    }),
                ],
            },
            {
                title: 'HUD',
                rows: [
                    dropdownRow<HudVisibility>('HUD visibility mode', [
                        { value: 'always', label: 'Always' },
                        { value: 'hideDuringGameplay', label: 'Hide during gameplay' },
                        { value: 'never', label: 'Never' },
                    ], s.hudVisibility, {
                        description: '"Hide during gameplay" still shows it in breaks and while paused. Shift+Tab cycles the modes in game; hold Ctrl to peek.',
                        keywords: 'interface overlay show hide hud',
                    }),
                    sliderRow('HUD scale', s.hudScale, mult, { keywords: 'interface size' }),
                    buttonRow('Open skin layout editor', () => game.openSkinEditor(), {
                        icon: 'brush',
                        description: 'Move, resize, hide and add HUD components (beatmap info, unstable rate, live pp…). Saved per skin. Ctrl+Shift+S from the menus.',
                        keywords: 'hud layout skin editor position move drag pp unstable rate',
                    }),
                    checkboxRow('Score', s.hudScore, { keywords: 'hud counter' }),
                    checkboxRow('Accuracy', s.hudAccuracy, { keywords: 'hud percent' }),
                    checkboxRow('Combo counter', s.hudCombo, { keywords: 'hud' }),
                    checkboxRow('Health bar', s.hudHealthBar, { keywords: 'hp hud' }),
                    checkboxRow('Show health bar even when you can\'t fail', s.hudHealthWhenCantFail, { keywords: 'hp no fail autoplay relax hud' }),
                    checkboxRow('Song progress bar', s.progressBar, { keywords: 'time hud' }),
                    checkboxRow('Show difficulty graph on progress bar', s.progressGraph, { keywords: 'density strain hud' }),
                    checkboxRow('Always show gameplay leaderboard', s.gameplayLeaderboard, {
                        description: 'Your score against this beatmap\'s local scores, on the left. Tab toggles it in game.',
                        keywords: 'leaderboard scores ranking hud tab',
                    }),
                    checkboxRow('Hit error meter', s.hitErrorMeter, { keywords: 'timing unstable rate hud' }),
                    checkboxRow('Key overlay', s.keyOverlay, { keywords: 'keys counter hud' }),
                    dropdownRow<KeyOverlayStyle>('Key overlay style', [
                        { value: 'lazer', label: 'lazer (2 keys, keyboard + mouse combined)' },
                        { value: 'stable', label: 'stable (K1 K2 M1 M2)' },
                    ], s.keyOverlayStyle, { keywords: 'keys counter mouse hud' }),
                    checkboxRow('Break overlay', s.hudBreakOverlay, { keywords: 'countdown rest hud' }),
                ],
            },
            {
                title: 'General',
                rows: [
                    dropdownRow<GameplayMechanics>('Gameplay mechanics', [
                        { value: 'lazer', label: 'osu!lazer' },
                        { value: 'stable', label: 'osu!stable' },
                    ], s.gameplayMechanics, {
                        description: 'Note lock, slider, spinner and health rules. lazer: a later note is only locked until the earlier one\'s time, late slider heads keep the ticks they passed, missed slider ends cost no health. stable: classic note lock, the legacy slider end and stable\'s spinner and HP rules. Applies from the next play.',
                        keywords: 'notelock note lock classic stable lazer slider spinner hp health drain mechanics rules',
                    }),
                    dropdownRow<ScoringMode>('Scoring mode', [
                        { value: 'standardised', label: 'Standardised (lazer 1M)' },
                        { value: 'classic', label: 'Classic (ScoreV1)' },
                    ], s.scoringMode, {
                        description: 'Score number only (accuracy and grades stay tied to mechanics). Standardised: lazer 1M + spinner bonus. Classic: stable ScoreV1, combo-scaled and uncapped. Applies from the next play.',
                        keywords: 'score scoring standardised classic lazer stable v1 v2 1m display',
                    }),
                    checkboxRow('Fullscreen when playing', s.fullscreenOnPlay),
                    sliderRow('Hold-to-confirm activation time', s.holdToConfirmMs, v => `${Math.round(v)} ms`, {
                        description: 'How long to hold the pause button or the quick retry key before it acts.',
                        keywords: 'hold pause retry delay confirm',
                    }),
                ],
            },
        ],
    };
}
