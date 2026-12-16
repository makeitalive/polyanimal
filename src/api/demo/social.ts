// Player search, friends and public profiles for the demo backend.
// Mirrors rpc_search_players / rpc_get_public_profile / rpc_*_friend in supabase/migrations/0006_social.sql.
// Everything returned here is safe for any signed-in player to see: no email, balances, rewards or verification.

import { ApiError } from '@/types';
import type { PlayerSummary, PublicProfile } from '@/types';
import { SOCIAL } from '@/config/game';
import type { DemoPlayer, DemoState } from './state';
import { getPlayer, isPlus, nowIso, ownedOf } from './engine';

const visible = (p: DemoPlayer) => p.role === 'player' && p.status === 'active';
const cmpName = (a: DemoPlayer, b: DemoPlayer) => {
  const A = a.displayName.toLowerCase(), B = b.displayName.toLowerCase();
  return A < B ? -1 : A > B ? 1 : 0;
};
const friendIds = (s: DemoState, viewerId: string) => new Set((s.friends ?? []).filter((f) => f.playerId === viewerId).map((f) => f.friendId));

function summary(s: DemoState, viewerId: string, p: DemoPlayer, friends: Set<string>): PlayerSummary {
  return {
    playerId: p.id, displayName: p.displayName, avatarAnimalId: p.avatarAnimalId, title: p.title, level: p.level,
    plus: isPlus(s, p.id), animalsOwned: ownedOf(s, p.id).length, isFriend: friends.has(p.id), isMe: p.id === viewerId,
  };
}

/** Plain-text, case-insensitive "contains" match (names that start with the text come first). */
export function searchPlayers(s: DemoState, viewerId: string, query: string): PlayerSummary[] {
  const q = query.trim().toLowerCase();
  if (q.length > SOCIAL.searchMaxChars) throw new ApiError('validation', `Search names are at most ${SOCIAL.searchMaxChars} characters.`);
  if (q.length > 0 && q.length < SOCIAL.searchMinChars) throw new ApiError('validation', `Type at least ${SOCIAL.searchMinChars} characters to search.`);
  const friends = friendIds(s, viewerId);
  const pool = s.players.filter(visible);
  const rows = q
    ? pool.filter((p) => p.displayName.toLowerCase().includes(q))
        .sort((a, b) => Number(b.displayName.toLowerCase().startsWith(q)) - Number(a.displayName.toLowerCase().startsWith(q)) || cmpName(a, b) || (a.id < b.id ? -1 : 1))
    // no search text → "players to meet": the highest levels first
    : pool.filter((p) => p.id !== viewerId).sort((a, b) => b.level - a.level || cmpName(a, b) || (a.id < b.id ? -1 : 1));
  return rows.slice(0, SOCIAL.searchLimit).map((p) => summary(s, viewerId, p, friends));
}

export function publicProfile(s: DemoState, viewerId: string, playerId: string): PublicProfile {
  const p = s.players.find((x) => x.id === playerId);
  if (!p || !visible(p)) throw new ApiError('not_found', 'That player could not be found.');
  const owned = ownedOf(s, playerId);
  return {
    ...summary(s, viewerId, p, friendIds(s, viewerId)),
    memberSince: p.createdAt,
    featuredAnimalId: p.featuredAnimalId,
    collection: owned.map((o) => ({ animalId: o.animalId, level: o.level })).sort((a, b) => b.level - a.level || (a.animalId < b.animalId ? -1 : 1)),
  };
}

export function listFriends(s: DemoState, viewerId: string): PlayerSummary[] {
  const friends = friendIds(s, viewerId);
  return s.players
    .filter((p) => friends.has(p.id) && visible(p))
    .sort((a, b) => cmpName(a, b) || (a.id < b.id ? -1 : 1))
    .map((p) => summary(s, viewerId, p, friends));
}

export function addFriend(s: DemoState, viewerId: string, friendId: string): void {
  getPlayer(s, viewerId);
  if (friendId === viewerId) throw new ApiError('validation', 'You can’t add yourself.');
  const target = s.players.find((p) => p.id === friendId);
  if (!target || !visible(target)) throw new ApiError('not_found', 'That player could not be found.');
  s.friends ??= [];
  if (s.friends.some((f) => f.playerId === viewerId && f.friendId === friendId)) return; // already a friend — nothing to do
  if (s.friends.filter((f) => f.playerId === viewerId).length >= SOCIAL.maxFriends) throw new ApiError('validation', `You can have up to ${SOCIAL.maxFriends} friends.`);
  s.friends.push({ playerId: viewerId, friendId, at: nowIso(s) });
}

export function removeFriend(s: DemoState, viewerId: string, friendId: string): void {
  if (!s.friends) return;
  s.friends = s.friends.filter((f) => !(f.playerId === viewerId && f.friendId === friendId));
}
