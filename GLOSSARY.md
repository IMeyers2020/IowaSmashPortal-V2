# Iowa Smash Portal

A community hub for Iowa Super Smash Bros. Ultimate players: tournament and player stats from StartGG, plus two games built on that data.

## Language

**Portal**:
The main site: tournaments, regions, player rankings and weekly stats. Excludes the two **Games**.
_Avoid_: Hub, dashboard

**Game**:
A playable feature built on Portal data: the **Daily Player Game** or the **Fantasy Bracket**.

**Iowa Player**:
A player whose StartGG location is Iowa, or who has a Region **Override**. A Region Override is the only way to add or place a player; there is no Override that excludes one.
_Avoid_: Local

**Iowa Tournament**:
A tournament whose venue is in Iowa.

**Override**:
An admin-set value for a player's Main Character, Secondary Character or Region that takes precedence over StartGG data. Clearing an Override returns the player to StartGG's answer.
_Avoid_: Correction, patch

**Snapshot**:
A published, read-only data file built from StartGG data with **Overrides** already merged in. The **Portal** and both **Games** read Snapshots, never raw StartGG data.
_Avoid_: Cache, export

**Epic**:
One of the three tracks of work, each ending in its own spec: the **Portal**, the **Daily Player Game**, the **Fantasy Bracket**.
_Avoid_: Track, milestone

**Admin**:
The single trusted account allowed to set **Overrides**. Everyone else is a regular user or anonymous.
_Avoid_: Moderator, superuser

**Region**:
A named, hand-curated area of Iowa (a set of cities or counties). Each **Iowa Player** belongs to at most one Region, and each **Iowa Tournament** has at most one, set from its venue.
_Avoid_: Area, zone, district

**Week**:
A calendar week, Monday to Sunday in Central time. A tournament belongs to the Week of its start date.
_Avoid_: Rolling week

**Win Rate**:
A player's sets won divided by sets played, over Iowa Tournaments only. Byes and DQs are not sets played.
_Avoid_: Win percentage, game win rate

**Upset**:
A set in which the winner had a worse seed than the loser. Its size is the winner's seed number minus the loser's. DQs are never Upsets.
_Avoid_: Surprise, giant killer

**Fantasy Tournament**:
An Iowa Tournament open for **Fantasy Bracket** entries: automatically any with a singles Ultimate event of 16+ entrants, unless the **Admin** forces it in or out.
_Avoid_: Fantasy event

**Entry**:
One user's set of picks for one **Fantasy Tournament**. Editable until the tournament's start time, then locked.
_Avoid_: Bracket (in code and specs), submission

**Category**:
One kind of pick in an **Entry**: **Top 8** (eight unordered players, 2 points each finishing in the top 8), **Ultimate Champion** (the winner, 10 points), **X Factor** (largest **Upset** the player gets, points equal its size), **Dark Horse** (seed minus placement), **Wet Blanket** (placement minus seed). X Factor, Dark Horse and Wet Blanket points are floored at 0 and capped at 20. Wet Blanket cannot share a player with any other Category.

**Stale**:
An **Entry** is stale when the tournament's entrant list or seeds changed after the user last saved it. Saving clears it.
