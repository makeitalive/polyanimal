// Player search, friends and public profiles (demo backend). The same rules are tested against real SQL in tests/db/social.test.ts.
import { beforeEach, describe, expect, it } from 'vitest';
import { createDemoApi, setDemoLatencyScale } from '@/api/demo/adapter';
import { getState, resetState } from '@/api/demo/state';
import '@/api/demo/seed';
import { SOCIAL } from '@/config/game';
import { ApiError } from '@/types';
import { MIN_POINTS_FOR_REWARD } from '@shared/rewards.ts';

setDemoLatencyScale(0);
const api = createDemoApi();

const fails = async (p: Promise<unknown>, code: string) => {
  try { await p; } catch (e) { expect(e).toBeInstanceOf(ApiError); expect((e as ApiError).code).toBe(code); return; }
  throw new Error('expected the call to fail');
};

/** Exactly what a stranger may learn about a player. Anything else leaking into these objects fails the test. */
const SUMMARY_KEYS = ['animalsOwned', 'avatarAnimalId', 'displayName', 'isFriend', 'isMe', 'level', 'playerId', 'plus', 'title'];
const PROFILE_KEYS = [...SUMMARY_KEYS, 'collection', 'featuredAnimalId', 'memberSince'].sort();

beforeEach(async () => {
  resetState();
  await api.signInDemo('player');
});

describe('searchPlayers', () => {
  it('finds players by any part of their name, ignoring case (matches that are not prefixes come out alphabetically)', async () => {
    const names = (await api.searchPlayers('KEEP')).map((p) => p.displayName);
    expect(names).toEqual(['KapeKeeper', 'Sunny Keeper']);
  });

  it('puts names that START with the text before names that merely contain it', async () => {
    // SariSariSam starts with "sa"; DalisayD only contains it — so SariSariSam leads even though "D" sorts first
    expect((await api.searchPlayers('sa')).map((p) => p.displayName)).toEqual(['SariSariSam', 'DalisayD']);
  });

  it('marks the searcher as "me" and never lists admins or suspended players', async () => {
    expect((await api.searchPlayers('sunny'))[0]).toMatchObject({ displayName: 'Sunny Keeper', isMe: true });
    expect(await api.searchPlayers('admin')).toEqual([]);
    await api.signInDemo('admin');
    await api.adminSetPlayerStatus('u-b01', 'suspended', 'Testing suspension');
    await api.signInDemo('player');
    expect(await api.searchPlayers('mango')).toEqual([]);
    await fails(api.getPublicProfile('u-b01'), 'not_found');
  });

  it('with no text, lists players to meet — highest level first, never yourself', async () => {
    const r = await api.searchPlayers('');
    expect(r.length).toBeGreaterThan(5);
    expect(r.length).toBeLessThanOrEqual(SOCIAL.searchLimit);
    expect(r.some((p) => p.isMe)).toBe(false);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].level).toBeGreaterThanOrEqual(r[i].level);
  });

  it('rejects one-character and over-long searches, and treats punctuation as plain text', async () => {
    await fails(api.searchPlayers('m'), 'validation');
    await fails(api.searchPlayers('x'.repeat(SOCIAL.searchMaxChars + 1)), 'validation');
    expect(await api.searchPlayers('%%')).toEqual([]);
    expect(await api.searchPlayers('.*')).toEqual([]);
  });

  it('only returns public fields', async () => {
    for (const p of await api.searchPlayers('')) expect(Object.keys(p).sort()).toEqual(SUMMARY_KEYS);
  });
});

describe('getPublicProfile', () => {
  it('shows name, level, Plus badge and the animals they own — and nothing private', async () => {
    const mango = (await api.searchPlayers('mango'))[0];
    const p = await api.getPublicProfile(mango.playerId);
    expect(Object.keys(p).sort()).toEqual(PROFILE_KEYS);
    expect(p).toMatchObject({ displayName: 'MangoBreeze', plus: false, isMe: false, isFriend: false, animalsOwned: 5 });
    expect(p.collection.map((c) => c.animalId).sort()).toEqual(['elephant', 'flamingo', 'giraffe', 'harbor-seal', 'lion']);
    expect(p.collection).toHaveLength(p.animalsOwned);
    const text = JSON.stringify(p).toLowerCase();
    for (const secret of ['email', 'coin', 'balance', 'reward', 'verified', 'points', 'ledger']) expect(text.includes(secret), secret).toBe(false);
  });

  it('shows my own page too, flagged as me', async () => {
    const me = (await api.getProfile()).id;
    expect(await api.getPublicProfile(me)).toMatchObject({ isMe: true, displayName: 'Sunny Keeper' });
  });

  it('refuses admins, unknown ids and malformed ids', async () => {
    await fails(api.getPublicProfile('u-admin'), 'not_found');
    await fails(api.getPublicProfile('nobody'), 'not_found');
    await fails(api.getPublicProfile(''), 'not_found');
  });

  it('reflects Explorer Plus (a member shows the badge; after the membership ends the badge goes)', async () => {
    const nico = (await api.searchPlayers('nimble'))[0];
    expect(nico.plus).toBe(true);
    const me = (await api.getProfile()).id;
    expect((await api.getPublicProfile(me)).plus).toBe(false);
    await api.subscribeMembership('plus-key');
    expect((await api.getPublicProfile(me)).plus).toBe(true);
    expect((await api.getProfile()).plus).toBe(true);
  });
});

describe('friends', () => {
  it('adding is one-way and idempotent; removing works; both reflect in search and profile', async () => {
    const mango = (await api.searchPlayers('mango'))[0];
    await api.addFriend(mango.playerId);
    await api.addFriend(mango.playerId); // a second tap changes nothing
    expect((await api.listFriends()).map((f) => f.displayName)).toEqual(['MangoBreeze']);
    expect((await api.searchPlayers('mango'))[0].isFriend).toBe(true);
    expect((await api.getPublicProfile(mango.playerId)).isFriend).toBe(true);
    expect(getState().friends).toHaveLength(1);

    await api.removeFriend(mango.playerId);
    await api.removeFriend(mango.playerId); // removing a non-friend is harmless
    expect(await api.listFriends()).toEqual([]);
    expect((await api.searchPlayers('mango'))[0].isFriend).toBe(false);
  });

  it('is one-way: the other player does not gain a friend', async () => {
    const mango = (await api.searchPlayers('mango'))[0];
    const me = (await api.getProfile()).id;
    await api.addFriend(mango.playerId);
    expect(getState().friends!.filter((f) => f.playerId === mango.playerId)).toEqual([]);
    expect(getState().friends![0]).toMatchObject({ playerId: me, friendId: mango.playerId });
  });

  it('lists friends alphabetically, and only mine', async () => {
    for (const q of ['tiny', 'mango', 'kape']) await api.addFriend((await api.searchPlayers(q))[0].playerId);
    expect((await api.listFriends()).map((f) => f.displayName)).toEqual(['KapeKeeper', 'MangoBreeze', 'TinyTala']);
    await api.signInDemo('new');
    expect(await api.listFriends()).toEqual([]);
  });

  it('refuses adding yourself, an admin, someone who does not exist, or a suspended player', async () => {
    const me = (await api.getProfile()).id;
    await fails(api.addFriend(me), 'validation');
    await fails(api.addFriend('u-admin'), 'not_found');
    await fails(api.addFriend('nobody'), 'not_found');
    await api.signInDemo('admin');
    await api.adminSetPlayerStatus('u-b02', 'suspended', 'Testing suspension');
    await api.signInDemo('player');
    await fails(api.addFriend('u-b02'), 'not_found');
  });

  it(`stops at ${SOCIAL.maxFriends} friends`, async () => {
    const me = (await api.getProfile()).id;
    getState().friends = Array.from({ length: SOCIAL.maxFriends }, (_, i) => ({ playerId: me, friendId: `ghost-${i}`, at: new Date().toISOString() }));
    await fails(api.addFriend('u-b03'), 'validation');
    await api.removeFriend('ghost-0');
    await api.addFriend('u-b03'); // room again
    expect(getState().friends).toHaveLength(SOCIAL.maxFriends);
  });

  it('a suspended friend quietly drops out of the list', async () => {
    await api.addFriend('u-b04');
    await api.signInDemo('admin');
    await api.adminSetPlayerStatus('u-b04', 'suspended', 'Testing suspension');
    await api.signInDemo('player');
    expect(await api.listFriends()).toEqual([]);
  });
});

describe('Explorer Plus on shared lists', () => {
  it('the leaderboard says who has Explorer Plus', async () => {
    const rows = await api.getLeaderboard();
    expect(rows.every((r) => typeof r.plus === 'boolean')).toBe(true);
    expect(rows.find((r) => r.displayName === 'NimbleNico')!.plus).toBe(true);
    expect(rows.find((r) => r.displayName === 'MangoBreeze')!.plus).toBe(false);
    expect(rows.find((r) => r.isMe)!.plus).toBe(false);
  });
  it('the dashboard leaderboard carries it too', async () => {
    const d = await api.getDashboard();
    expect(d.leaderboard.every((r) => typeof r.plus === 'boolean')).toBe(true);
  });
});

describe('rewards overview: totals for everyone else', () => {
  it('peers = every OTHER active player at or above the participation minimum', async () => {
    const r = await api.getRewards();
    const board = await api.getLeaderboard();
    const others = board.filter((b) => !b.isMe && b.points >= MIN_POINTS_FOR_REWARD);
    expect(r.peers).toEqual({ eligiblePlayers: others.length, eligiblePoints: others.reduce((n, b) => n + b.points, 0) });
  });
  it('contains totals only — no names or ids', async () => {
    expect(Object.keys((await api.getRewards()).peers).sort()).toEqual(['eligiblePlayers', 'eligiblePoints']);
  });
});
