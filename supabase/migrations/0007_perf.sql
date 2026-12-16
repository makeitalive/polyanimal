-- Performance only: no behaviour change.
--
-- The leaderboard, the rewards "other players" totals and the monthly allocation all add up activity_events for ONE period
-- across every player. The existing index starts with player_id, so those queries could not use it and read the whole table.
-- Leading with period (and carrying points) lets them be answered from the index alone, which keeps a small database
-- instance quick and cheap as the table grows.
create index if not exists activity_by_period on public.activity_events (period, player_id) include (points);
