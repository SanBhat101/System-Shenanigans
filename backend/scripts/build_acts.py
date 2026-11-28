"""Source of The Great Bottleneck, Acts II and III. Run to regenerate app/content/story/act2.json and act3.json.

Act I is hand-written JSON (story/act1.json). Acts II and III carry the architecture, metrics and flags from the act
before, so choices here can `require` flags set in earlier acts. Flags the bosses read are listed in
app/engines/story_engine.py (simulate_partition, FINAL_FLAGS).
"""

import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "app" / "content" / "story"
BASE_METRICS = {"speed": 55, "throughput": 50, "consistency": 55, "availability": 55, "budget": 60, "maintainability": 55, "morale": 60}


def L(speaker, text):
    return {"speaker": speaker, "text": text}


def C(id, text, outcome, next, effects=None, flags=(), add=None, requires=(), forbids=(), faction="neutral"):
    return {"id": id, "text": text, "outcome": outcome, "effects": effects or {}, "add": add or {}, "flags": list(flags),
            "requires": list(requires), "forbids": list(forbids), "next": next, "faction": faction}


def S(id, title, backdrop, lines, choices, concepts=()):
    return {"id": id, "kind": "dialog", "title": title, "backdrop": backdrop, "lines": lines, "choices": choices, "concepts": list(concepts)}


def ending(id, title, result, backdrop, lines, cliffhanger):
    return {"id": id, "kind": "ending", "title": title, "backdrop": backdrop, "result": result, "lines": lines, "cliffhanger": cliffhanger, "concepts": []}


# ======================================================================================================
# ACT II: PARTITION LINES
# ======================================================================================================

ACT2_SCENES = [
    S("a2_s01_aftermath", "The Morning After", "dawn", [
        L("Narrator", "Three weeks after the Festival, Beacon carries more than greetings. Cargo manifests, contracts and the savings of forty worlds now flow through it."),
        L("Vera Quorum", "Success has a weight, Architect. Every manifest is a write, and every write still lands on one primary database."),
        L("Otto", "The write graph looks the way the read graph did before the Festival. I've learned that this is a bad shape."),
        L("Sela Shard", "Sela Shard, data engineer, on loan from the Order's archive on Mira. I've split bigger databases than this one. Say the word."),
    ], [
        C("shard", "Split the data across four shards.", "Sela starts drawing seams through the schema. From now on every query has to ask a new question first: which shard?",
          "a2_s02_shard_key", {"throughput": 12, "maintainability": -8, "budget": -8}, ["sharding"], {"shard": 4}, faction="order"),
        C("big_db2", "Buy an even bigger primary. It worked last time.", "The largest database machine in the quadrant arrives on a cargo hauler. Writes breathe again. There is no bigger machine after this one.",
          "a2_s03_hotspot", {"budget": -15, "throughput": 8}, ["big_db2"]),
        C("archive", "Move old manifests to cold storage and keep the primary lean.", "Half the table moves to the archive. Writes are still one machine's job, but it's a calmer machine.",
          "a2_s03_hotspot", {"speed": 6, "throughput": 4, "consistency": -3}, ["archival"]),
    ], ["sharding", "vertical_scaling"]),

    S("a2_s02_shard_key", "Choosing the Seam", "database", [
        L("Sela Shard", "A shard key is forever. Choose the wrong one and you'll spend a year migrating off it."),
        L("Vera Quorum", "Think about how your users behave, not just how your tables look."),
        L("Otto", "Can't we split it alphabetically? A to F, G to M, and so on?"),
        L("Sela Shard", "We could. Then every captain named Zephyr would share one very lonely server."),
    ], [
        C("by_world", "Shard by home world. Each world's data lives together.", "Clean and intuitive: Tessaly's data lives on the Tessaly shard, and a query about one world never crosses a seam. Busy worlds get busy shards.",
          "a2_s03_hotspot", {"speed": 8, "maintainability": 5}, ["shard_by_world"]),
        C("by_hash", "Hash the account ID and spread accounts evenly.", "Load spreads evenly across four shards. Adding a fifth shard later will reshuffle almost every key.",
          "a2_s03_hotspot", {"throughput": 8, "maintainability": -3}, ["shard_hash"]),
        C("ring", "Consistent hashing on a ring, with virtual nodes.", "More moving parts today. But when you add shards later, only a sliver of keys has to move.",
          "a2_s03_hotspot", {"throughput": 8, "maintainability": 4, "budget": -5, "morale": -3}, ["shard_ring"], faction="order"),
    ], ["hot_partition", "consistent_hashing"]),

    S("a2_s03_hotspot", "Lady Hotspot", "syndicate", [
        L("Narrator", "On Tessaly, the Singer posts a single line: 'Meet me on Beacon tonight.' Two billion fans press refresh."),
        L("Lady Hotspot", "I am Lady Hotspot of the Entropy Syndicate. I don't need an army. I need one key that everyone wants at once."),
        L("Rhea Failover", "One record is taking more traffic than the rest of the database combined. Whatever it lives on is melting."),
    ], [
        C("salt", "Split the hot key: salt it across shards and merge on read.", "The Singer's feed is now eight keys on four shards, merged when read. Lady Hotspot hisses and withdraws.",
          "a2_s04_divide", {"throughput": 10, "maintainability": -5}, ["salted_keys"], requires=["sharding"], faction="order"),
        C("edge_cache", "Serve the hot feed from a CDN, cached for ten seconds.", "Fans see a feed up to ten seconds old. Nobody minds. The database sees one request every ten seconds instead of millions.",
          "a2_s04_divide", {"speed": 10, "consistency": -6, "budget": -6}, ["hot_cache"], {"cdn": 1}),
        C("throttle", "Rate-limit the Singer's fans.", "Fans get 'please wait'. They are not patient people. Trust in Beacon dips across Tessaly.",
          "a2_s04_divide", {"availability": -6, "morale": -4}, ["fan_throttle"]),
    ], ["hot_partition", "cdn"]),

    S("a2_s04_divide", "Across the Kel Divide", "divide", [
        L("Narrator", "Tessaly is forty light-milliseconds from Kel. Every request from there crosses the Divide link, and waits."),
        L("Vera Quorum", "Forty milliseconds there and forty back, on every query. The Tessalians deserve a relay of their own."),
        L("Rhea Failover", "A second region means a second copy of everything. And two copies can disagree."),
    ], [
        C("active_passive", "Open a Tessaly region as a warm standby: one primary, one follower.", "Tessaly reads locally; writes still cross the Divide to the primary at Kel. Failover is possible, if someone decides when.",
          "a2_s05_cap", {"availability": 10, "speed": 6, "budget": -10}, ["active_passive"], {"region": 1}, faction="order"),
        C("active_active", "Open a Tessaly region that accepts writes too: active-active.", "Both regions take writes. Tessalians are delighted. The replication engineers have stopped smiling.",
          "a2_s05_cap", {"speed": 14, "availability": 10, "consistency": -10, "budget": -14}, ["active_active"], {"region": 1}),
        C("cdn_only", "No second region. Put a CDN on Tessaly and keep one source of truth.", "Cached pages are fast on Tessaly. Writes still cross the Divide, and if the link breaks, Tessaly is on its own.",
          "a2_s05_cap", {"speed": 6, "budget": -4, "consistency": 4}, ["cdn_only"], {"cdn": 1}),
    ], ["multi_region", "replication_lag"]),

    S("a2_s05_cap", "The Consistency Question", "council", [
        L("Vera Quorum", "One day the Divide link will fail. Not if. When. And on that day, each side of the Divide will have to decide alone."),
        L("Sela Shard", "If Tessaly can't reach Kel, does it keep taking writes and risk the two sides disagreeing? Or does it refuse, and stay correct but unavailable?"),
        L("Otto", "Can we have both?"),
        L("Vera Quorum", "Not during a partition. It's one of the oldest laws there is."),
    ], [
        C("quorum", "Choose consistency. Writes need a majority; the minority side refuses.", "When the link breaks, whichever side holds the majority carries on. The other side politely says 'try again later'.",
          "a2_s06_twins", {"consistency": 12, "availability": -6}, ["quorum"], forbids=["cdn_only"], faction="order"),
        C("lww", "Choose availability. Both sides accept writes; the latest timestamp wins.", "Nobody is ever refused. When the sides reconcile, some writes quietly lose to a later timestamp.",
          "a2_s06_twins", {"availability": 10, "consistency": -10}, ["lww"], forbids=["cdn_only"]),
        C("crdt", "Choose availability, with data types that merge safely (CRDTs).", "Counters, sets and cargo lists that can be edited on both sides and always converge. They're harder to design, and some data doesn't fit them.",
          "a2_s06_twins", {"availability": 8, "consistency": 4, "maintainability": -8, "budget": -6}, ["crdt"], requires=["active_active"]),
        C("single_truth", "Keep one source of truth. In a split, Tessaly reads cached pages only.", "Correctness is never in doubt. During a split, Tessaly can look but not touch.",
          "a2_s06_twins", {"consistency": 8, "availability": -4}, ["single_truth"], requires=["cdn_only"]),
    ], ["cap_theorem", "quorum", "crdt", "eventual_consistency"]),

    S("a2_s06_twins", "The Twins of Split-Brain", "syndicate", [
        L("Narrator", "Two figures step out of the replication logs, identical to the last byte."),
        L("Primus", "I am the leader."),
        L("Secundus", "No. I am the leader. And we will both keep writing."),
        L("Rhea Failover", "They're after failover. When a primary goes quiet, whoever takes over had better be the only one who does."),
    ], [
        C("fencing", "Leader leases with fencing tokens: a deposed leader's writes are rejected.", "Every write carries the leader's token. An old leader that wakes up late finds its writes refused at the door.",
          "a2_s07_views", {"consistency": 10, "maintainability": -4}, ["fencing"], faction="order"),
        C("manual", "No automatic failover. A human on call decides.", "Safe, slow, and dependent on someone answering a page at 3 a.m.",
          "a2_s07_views", {"consistency": 6, "availability": -6, "morale": -5}, ["manual_failover"]),
        C("naive", "Fail over the moment heartbeats stop.", "Failover in two seconds flat. Unless the old primary was only slow, not dead...",
          "a2_s07_views", {"availability": 8, "consistency": -8}, ["naive_failover"], faction="syndicate"),
    ], ["split_brain", "quorum"]),

    S("a2_s07_views", "The Council Wants Everything", "council", [
        L("Councillor Ammet", "The Council wants a live map of every cargo ship on Beacon, updated every second."),
        L("Sela Shard", "That query touches every shard and joins five tables. On a good day it takes eleven seconds."),
        L("Vera Quorum", "The shape you write data in doesn't have to be the shape you read it in."),
    ], [
        C("cqrs", "Build a read model: project every write into a view shaped for the map (CQRS).", "The map now reads from its own table, updated by events a moment after each write. It's fast, and always slightly behind.",
          "a2_s08_dual", {"speed": 10, "consistency": -5, "maintainability": -4, "budget": -6}, ["cqrs"], {"read_model": 1}, faction="order"),
        C("scatter", "Scatter-gather: query every shard in parallel and merge.", "It works, at the speed of the slowest shard, and it gets slower with every shard you add.",
          "a2_s08_dual", {"speed": -4, "throughput": -6}, ["scatter"]),
        C("slow_map", "Run it against the replicas and let it be slow.", "The Council gets a map that refreshes every eleven seconds and an architect who stops answering their messages.",
          "a2_s08_dual", {"speed": -6, "morale": -3}, ["slow_map"]),
    ], ["cqrs", "read_replicas"]),

    S("a2_s08_dual", "Lord N+1's Second Gift", "syndicate", [
        L("Narrator", "A familiar figure returns, carrying a gift tied with two ribbons."),
        L("Lord N+1", "Remember me? I've changed. Here: whenever you save a manifest, simply publish an event as well. Two calls. What could go wrong?"),
        L("Sela Shard", "If the save succeeds and the publish fails, the read models and the customs office never hear about it. If the publish succeeds and the save fails, they hear about something that never happened."),
    ], [
        C("outbox", "Transactional outbox: write the event in the same transaction, publish it afterwards.", "The row and its event are saved together or not at all. A relay publishes the outbox. Lord N+1 looks genuinely hurt.",
          "a2_s09_saga", {"consistency": 10, "maintainability": -3, "speed": -2}, ["outbox", "event_backbone"], {"event_log": 1}, faction="order"),
        C("dual", "Accept the gift: save, then publish.", "Fast and simple. Somewhere, very occasionally, an event goes missing, and nobody will know which one.",
          "a2_s09_saga", {"speed": 6, "consistency": -10}, ["dual_write"], faction="syndicate"),
        C("cdc", "Change data capture: stream the database's own log as events.", "Every committed change becomes an event, straight from the transaction log. It's another system to run, but nothing is missed.",
          "a2_s09_saga", {"consistency": 8, "budget": -8, "maintainability": -4}, ["cdc", "event_backbone"], {"event_log": 1}),
    ], ["outbox_pattern", "event_driven", "event_sourcing"]),

    S("a2_s09_saga", "The Cargo Contract", "database", [
        L("Narrator", "A single cargo booking now touches three services, Cargo, Payments and Customs, each with its own database."),
        L("Otto", "Payment went through, customs rejected it, and the cargo bay is reserved forever. Is that a feature?"),
        L("Vera Quorum", "There's no lock that spans three databases and two star systems. You need another way to stay correct."),
    ], [
        C("saga", "A saga: run each step in turn, and on failure run compensating undos.", "Reserve, charge, clear customs. If customs says no, refund and release. Every step knows how to take itself back.",
          "a2_s10_neighbor", {"consistency": 10, "maintainability": -6}, ["saga"], faction="order"),
        C("two_pc", "Two-phase commit across all three services.", "Correct and simple to reason about, as long as the coordinator and the network never fail halfway through.",
          "a2_s10_neighbor", {"consistency": 8, "availability": -8, "speed": -5}, ["two_pc"]),
        C("hope", "Call them in order and hope.", "Most bookings work. The ones that don't become support tickets, then lawyers.",
          "a2_s10_neighbor", {"speed": 6, "consistency": -12}, ["hope"], faction="syndicate"),
    ], ["saga", "idempotency"]),

    S("a2_s10_neighbor", "The Slow Neighbour", "traffic", [
        L("Narrator", "Tessaly Customs upgrades its systems. Every customs check now takes eight seconds instead of eighty milliseconds."),
        L("Rhea Failover", "All our request threads are waiting on customs. Two hundred threads, all asleep. Cargo, payments, even login are starting to stall."),
        L("Vera Quorum", "When a dependency slows down, the work in flight piles up behind it. One slow neighbour can stop the whole street."),
    ], [
        C("breakers", "Circuit breakers with tight timeouts: fail fast while customs is sick.", "After a few slow calls the breaker opens. Bookings queue for customs later, and everything else keeps moving.",
          "a2_s11_eve", {"availability": 10, "maintainability": -3}, ["breakers"], faction="order"),
        C("bulkheads", "Bulkheads: customs calls get their own small thread pool.", "Customs can exhaust its own pool and nothing else. The rest of Beacon doesn't notice.",
          "a2_s11_eve", {"availability": 8, "budget": -4}, ["bulkheads"]),
        C("big_pools", "Raise the thread pool to two thousand.", "More threads, more memory, more waiting. The pile-up just gets bigger before it falls over.",
          "a2_s11_eve", {"throughput": 4, "availability": -8}, ["big_pools"], faction="syndicate"),
    ], ["circuit_breaker", "bulkhead", "retry_storm"]),

    S("a2_s11_eve", "The Alignment", "festival", [
        L("Narrator", "In three days the moons of Kel and Tessaly align, and solar wind will sever the Divide link for hours. The Syndicate has been waiting for this."),
        L("Primus", "When the link falls, we will each rule one side."),
        L("Vera Quorum", "Prepare as you see fit, Architect. This time the enemy isn't traffic. It's the gap between your copies."),
    ], [
        C("game_day", "Run a game day: cut the link on purpose tonight and watch what breaks.", "You cut the link at 21:00. Three things break that nobody expected. By midnight, all three are fixed.",
          "a2_boss", {"morale": -4, "availability": 6, "maintainability": 4}, ["game_day"], faction="order"),
        C("runbook", "Write the runbook: who does what, minute by minute, during a split.", "Every role, every command, every decision point, written down while everyone is calm.",
          "a2_boss", {"maintainability": 6, "morale": 3}, ["runbook"]),
        C("more_shards", "Add two more shards and hope capacity covers it.", "More capacity, more seams. Sela rebalances through the night.",
          "a2_boss", {"throughput": 8, "budget": -10}, ["more_shards"], {"shard": 2}, requires=["sharding"]),
        C("rest", "Do nothing special. Links rarely fail for long.", "Everyone gets a quiet evening. The Twins smile.",
          "a2_boss", {"morale": 4, "budget": 4}, ["complacent"], faction="syndicate"),
    ], ["chaos_engineering"]),

    {"id": "a2_boss", "kind": "boss", "title": "Split-Brain", "backdrop": "boss", "boss": "split_brain",
     "concepts": ["split_brain", "cap_theorem", "multi_region"],
     "lines": [
         L("Narrator", "The moons align. At 03:12 the Divide link goes dark."),
         L("Primus", "Now there are two of everything."),
         L("Secundus", "Which one is true?"),
         L("Vera Quorum", "Your copies are on their own now. Let's see what they believe."),
     ],
     "on_victory": "a2_end_victory", "on_pyrrhic": "a2_end_pyrrhic", "on_defeat": "a2_end_defeat"},

    ending("a2_end_victory", "One Truth, Two Worlds", "victory", "dawn", [
        L("Narrator", "When the link returns, Kel and Tessaly compare notes, and agree. Not one manifest is lost. The Twins dissolve into a single, confused log line."),
        L("Sela Shard", "Reconciliation finished in four seconds. I've waited my whole career to say that."),
        L("Vera Quorum", "You chose your trade-offs before the crisis, not during it. That's the whole craft."),
    ], [
        L("Narrator", "In the hush after the Alignment, Dex Tracer of the Order's observability corps sends a single message: 'Something is moving through Beacon that none of our dashboards can see.'"),
        L("???", "You fixed the seams, Architect. Clever. But I don't live in the seams. I live wherever you are narrowest. Right now, that is your {weakest}."),
        L("Narrator", "The Big Bottleneck has stopped hiding. Act III: The Narrowest Point."),
    ]),
    ending("a2_end_pyrrhic", "Reconciled, Mostly", "pyrrhic", "dawn", [
        L("Narrator", "The link returns. Most records agree. Some don't, and an army of clerks spends a week deciding which cargo ship really docked where."),
        L("Rhea Failover", "We kept flying. Half the instruments were lying to us, but we kept flying."),
        L("Vera Quorum", "Write the postmortem tonight, while everyone still remembers the details."),
    ], [
        L("Narrator", "Deep in the reconciliation logs, one conflict refuses to resolve. It rewrites itself every time someone looks at it."),
        L("???", "You felt that, didn't you? The strain in your {weakest}. I was testing it. Next time I won't be testing."),
        L("Narrator", "The Big Bottleneck is gathering strength. Act III: The Narrowest Point."),
    ]),
    ending("a2_end_defeat", "Two Histories", "defeat", "outage", [
        L("Narrator", "When the link returns, Kel and Tessaly each have their own story of the last six hours, and both are signed and certain. Beacon now has two pasts."),
        L("Otto", "I tried to merge them. The merge tool asked me which universe I preferred."),
        L("Vera Quorum", "We'll recover. Slowly, by hand. And we'll never again make these decisions at 3 a.m."),
    ], [
        L("Narrator", "In the gap between the two histories, something grows fat on the confusion."),
        L("???", "Thank you, Architect. Every split you leave open, I widen. Your {weakest} is mine now."),
        L("Narrator", "The Big Bottleneck no longer needs to hide. Replay this act, or face Act III: The Narrowest Point."),
    ]),
]

ACT2 = {
    "id": "act2", "order": 2, "title": "Act II: Partition Lines", "subtitle": "Two star systems. One fragile link. Two leaders who both think they're in charge.",
    "next_act": "act3", "carry": True, "start": "a2_s01_aftermath", "start_metrics": BASE_METRICS, "start_architecture": {},
    "components": [
        {"id": "cdn", "name": "CDN", "tier": "edge", "capacity": 0, "blurb": "Cached pages close to every user."},
        {"id": "region", "name": "Tessaly Region", "tier": "edge", "capacity": 0, "blurb": "A second copy of Beacon across the Divide."},
        {"id": "read_model", "name": "Read Model", "tier": "cache", "capacity": 0, "blurb": "A view shaped for reading, fed by events."},
        {"id": "shard", "name": "Shards", "tier": "data", "capacity": 0, "blurb": "Slices of the data. The shard key decides their fate."},
        {"id": "event_log", "name": "Event Log", "tier": "async", "capacity": 0, "blurb": "Every change, in order, for anyone who needs it."},
    ],
    "scenes": ACT2_SCENES,
}

# ======================================================================================================
# ACT III: THE NARROWEST POINT
# ======================================================================================================

ACT3_SCENES = [
    S("a3_s01_blind", "Flying Blind", "station", [
        L("Narrator", "A year later, Beacon is the trade backbone of forty worlds: four hundred services, nine thousand dashboards, and one problem nobody can find."),
        L("Otto", "Every graph is green. And yet the cargo guilds of Vell say checkout takes forty seconds."),
        L("Dex Tracer", "Dex Tracer, observability corps. Your dashboards measure each service alone. Your users experience all of them at once."),
    ], [
        C("tracing", "Instrument everything with distributed tracing.", "Every request now carries a trace ID across every service it touches. The forty-second checkout turns out to be one forgotten retry loop, four services deep.",
          "a3_s02_slo", {"maintainability": 8, "budget": -8, "speed": 4}, ["tracing"], {"tracer": 1}, faction="order"),
        C("dashboards", "Build more dashboards, one per service.", "Nine thousand and forty dashboards. Each one green. The guilds still wait forty seconds.",
          "a3_s02_slo", {"morale": -4, "budget": -3}, ["dashboards"]),
        C("log_everything", "Log every request in full, everywhere.", "The logging bill now exceeds the compute bill. Somewhere in four petabytes of logs is the answer.",
          "a3_s02_slo", {"budget": -12, "speed": -4, "maintainability": 2}, ["log_everything"]),
    ], ["distributed_tracing", "observability"]),

    S("a3_s02_slo", "What Does 'Up' Mean?", "council", [
        L("Councillor Ammet", "The Council demands one hundred percent uptime. Not ninety-nine. One hundred."),
        L("Vera Quorum", "One hundred percent means never deploying, never changing, never growing. The Syndicate would love that."),
        L("Dex Tracer", "Pick a target users can actually feel, and treat what's left over as a budget you're allowed to spend."),
    ], [
        C("slo", "Define SLOs and error budgets for each user journey.", "Checkout: 99.95%. Search: 99.5%. When a budget runs low, that team slows down and fixes reliability. Arguments become arithmetic.",
          "a3_s03_leech", {"maintainability": 6, "morale": 6, "availability": 4}, ["slo"], faction="order"),
        C("mandate", "Accept the mandate: one hundred percent, no exceptions.", "Every deploy now needs a council waiver. Deploys stop. Fixes stop too.",
          "a3_s03_leech", {"morale": -12, "speed": -5}, ["five_nines_mandate"], faction="syndicate"),
        C("no_slo", "No targets. Everyone just does their best.", "Every outage becomes an argument about whether it really counts.",
          "a3_s03_leech", {"morale": 2, "availability": -5}, ["no_slo"]),
    ], ["slo_error_budget"]),

    S("a3_s03_leech", "The Memory Leech", "syndicate", [
        L("Narrator", "Something is feeding on Beacon. Not the averages, which look fine, but the slowest one percent of requests."),
        L("Memory Leech", "I am the Memory Leech. I live in your p99. Your users meet me once in every hundred requests, and each of your pages makes fifty requests."),
        L("Dex Tracer", "Fan-out multiplies the tail. A page that waits on fifty calls is as slow as the slowest of them."),
    ], [
        C("hedging", "Tight timeouts and hedged requests: if a call is slow, ask a second replica.", "The slowest calls get a backup request after 50ms. The tail collapses. The Leech goes hungry.",
          "a3_s04_schema", {"speed": 10, "budget": -5}, ["hedging"], faction="order"),
        C("aggregate", "Cut the fan-out: one aggregate call per page.", "Fifty calls become three. Fewer chances to hit the tail, and a new service to maintain.",
          "a3_s04_schema", {"speed": 8, "maintainability": -4, "throughput": 4}, ["aggregate"]),
        C("nightly_restart", "Restart every service nightly to clear the leak.", "Memory resets every night. The leak is still there, waiting for the next evening.",
          "a3_s04_schema", {"speed": 3, "availability": -4, "morale": -3}, ["nightly_restart"], faction="syndicate"),
    ], ["tail_latency", "littles_law"]),

    S("a3_s04_schema", "Changing the Engine Mid-Flight", "database", [
        L("Sela Shard", "The manifests table needs a new shape for interstellar customs. It has ten billion rows, and it can never go down."),
        L("Otto", "What if we do it at night? Night somewhere is... day somewhere else. Oh."),
        L("Vera Quorum", "Every version of the code that's still running has to keep working through every step."),
    ], [
        C("expand_contract", "Expand, migrate, contract: add the new column, write both, backfill, then switch.", "Five small, reversible steps over two weeks. Nobody notices a thing, which is the point.",
          "a3_s05_launch", {"availability": 6, "maintainability": 4, "speed": -3, "morale": -2}, ["expand_contract"], faction="order"),
        C("replay", "Build the new table by replaying the event log.", "The event log from Act II pays off: the new table is rebuilt from history, verified, and switched over.",
          "a3_s05_launch", {"consistency": 6, "maintainability": 6, "budget": -6}, ["replay_migration", "expand_contract"], requires=["event_backbone"]),
        C("big_bang", "One big migration in the maintenance window.", "It takes nine hours instead of two. The maintenance window was three.",
          "a3_s05_launch", {"availability": -10, "speed": 4}, ["big_bang_schema"]),
    ], ["expand_contract", "event_sourcing"]),

    S("a3_s05_launch", "The Dark Launch", "outpost", [
        L("Narrator", "The Council wants Beacon's new feature, Instant Customs, live in time for the Grand Conjunction."),
        L("Rhea Failover", "We've never run it at real load. Nobody has."),
        L("Dex Tracer", "Then the first real test will be the busiest day in a century. I'd rather it wasn't."),
    ], [
        C("flags", "Ship it dark behind feature flags, then ramp from 1% to 100%.", "At 1% a bug appears. Off goes the flag, in seconds, without a deploy. At 100% it's flawless.",
          "a3_s06_blast", {"availability": 6, "maintainability": -2}, ["feature_flags"], faction="order"),
        C("canary", "Canary it in one region for a week first.", "Tessaly gets Instant Customs a week early and finds two bugs for everyone else.",
          "a3_s06_blast", {"availability": 4, "speed": -2}, ["canary_cells"]),
        C("ship_it", "Ship it to everyone at once. It's Conjunction season!", "Instant Customs is instantly everywhere, bugs included.",
          "a3_s06_blast", {"morale": 4, "availability": -8}, ["ship_it"], faction="syndicate"),
    ], ["feature_flags", "canary_release"]),

    S("a3_s06_blast", "Blast Radius", "outage", [
        L("Narrator", "Last week, one malformed manifest crashed every app server on Beacon, across all forty worlds."),
        L("Rhea Failover", "Same request, every server, one after another, as each retry handed it to the next. Beautiful. Horrifying."),
        L("Vera Quorum", "When everything is shared, everything fails together."),
    ], [
        C("cells", "Split Beacon into independent cells, each serving a slice of worlds.", "Three complete copies of Beacon, each serving its own worlds. A poison manifest now takes down one cell, not the galaxy.",
          "a3_s07_shed", {"availability": 12, "budget": -12, "maintainability": -4}, ["cells"], {"cell": 3}, faction="order"),
        C("tenant_bulkheads", "Bulkheads per guild: separate pools for the biggest customers.", "The largest guilds get their own pools. Smaller ones still share a fate.",
          "a3_s07_shed", {"availability": 6, "budget": -4}, ["bulkheads"]),
        C("one_big", "Keep one big cluster, and validate inputs harder.", "That manifest won't get through again. The next, different one might.",
          "a3_s07_shed", {"maintainability": 3, "availability": 2}, ["one_big"]),
    ], ["cell_architecture", "bulkhead"]),

    S("a3_s07_shed", "Who Waits?", "traffic", [
        L("Dex Tracer", "At the Conjunction we will get more traffic than we can serve. That's not pessimism, it's a forecast."),
        L("Vera Quorum", "So decide now, calmly, who waits. Not at three in the morning."),
        L("Otto", "Can't everybody just wait a little bit?"),
        L("Dex Tracer", "If everybody waits a little, the checkout times out for everybody."),
    ], [
        C("priority", "Priority classes: checkout first, recommendations last; shed from the bottom.", "Every request now carries a priority. Under pressure, Beacon drops the least important work first and protects the rest.",
          "a3_s08_conway", {"availability": 10, "morale": 2}, ["priority_shedding"], faction="order"),
        C("queue_all", "Queue everything and drain it as fast as possible.", "Nothing is ever dropped. Some of it is delivered after the customer has given up.",
          "a3_s08_conway", {"availability": 4, "speed": -8}, ["queue_all"]),
        C("autoscale", "Autoscale and trust it.", "Capacity follows load, eventually, and costs whatever it costs.",
          "a3_s08_conway", {"budget": -8, "throughput": 6}, ["autoscale"]),
    ], ["load_shedding", "backpressure", "graceful_degradation"]),

    S("a3_s08_conway", "The Org Chart Strikes Back", "council", [
        L("Narrator", "Forty teams now work on Beacon. Every change to the shared schema needs twelve approvals and three meetings."),
        L("Otto", "I shipped a one-line fix. It took nineteen days. The line was a comma."),
        L("Vera Quorum", "Your architecture and your organisation are the same drawing. Change one and you've changed the other."),
    ], [
        C("ownership", "Teams own their services end to end, and a platform team paves the road.", "Each team ships on its own schedule, on shared, well-lit tooling. Otto's next comma takes nine minutes.",
          "a3_s09_eve", {"maintainability": 10, "morale": 10, "budget": -6}, ["ownership"], faction="order"),
        C("board", "A central architecture board approves every change.", "Consistency improves. So does the queue outside the board's door.",
          "a3_s09_eve", {"consistency": 4, "morale": -8, "speed": -4}, ["arch_board"]),
        C("free", "Let every team do whatever it wants.", "Forty teams, forty frameworks, eleven message formats. Velocity is spectacular, briefly.",
          "a3_s09_eve", {"speed": 6, "maintainability": -10}, ["free_for_all"], faction="syndicate"),
    ], ["conways_law"]),

    S("a3_s09_eve", "The Grand Conjunction", "festival", [
        L("Narrator", "Tomorrow all forty worlds align for the first time in a century, and every one of them will trade at once."),
        L("???", "I am not a server, Architect. I am not a queue. I am wherever you are narrowest. Tomorrow I come for all of it."),
        L("Vera Quorum", "Then we'll meet it the way we've met everything else: with what we've built, and with each other."),
    ], [
        C("final_game_day", "Full-scale game day: replay last year's peak at three times the volume.", "The rehearsal shows you exactly where Beacon will strain first, and second, and third.",
          "a3_boss", {"morale": -4, "availability": 6}, ["final_game_day"], faction="order"),
        C("reserve", "Pre-provision a capacity reserve you can throw at any tier.", "Expensive idle capacity, standing by. Tomorrow it may be the cheapest thing you ever bought.",
          "a3_boss", {"budget": -12, "availability": 4}, ["reserve_capacity"]),
        C("rest", "Send everyone home to sleep.", "Tired engineers make worse decisions. Tonight, nobody on the team is tired.",
          "a3_boss", {"morale": 10}, ["rested"]),
    ], ["capacity_planning", "chaos_engineering"]),

    {"id": "a3_boss", "kind": "boss", "title": "The Big Bottleneck", "backdrop": "core", "boss": "big_bottleneck",
     "concepts": ["theory_of_constraints"],
     "lines": [
         L("Narrator", "The Conjunction begins. Traffic climbs past every forecast, and keeps climbing."),
         L("???", "There you are. Let me show you your narrowest point."),
         L("Vera Quorum", "It will move each time you widen something, Architect. That's how bottlenecks work. Keep up with it."),
     ],
     "on_victory": "a3_end_victory", "on_pyrrhic": "a3_end_pyrrhic", "on_defeat": "a3_end_defeat"},

    ending("a3_end_victory", "Ahead of the Narrowest Point", "victory", "dawn", [
        L("Narrator", "Forty worlds trade through the longest night in a century, and every manifest arrives. The Big Bottleneck squeezes, and finds nothing narrow enough to hold."),
        L("Vera Quorum", "You didn't defeat the Bottleneck, Architect. Nobody does. You stayed ahead of it. That is the whole job."),
        L("Otto", "I'm going to frame this graph too. I need a bigger wall."),
    ], [
        L("Narrator", "In the quiet after the Conjunction, Dex's traces show something new: requests that no world sent."),
        L("???", "Did you think I was gone? I only moved. Widen your {weakest} and I will wait in whatever is narrowest next. There is always a narrowest point."),
        L("Narrator", "Far beyond the forty worlds, a new kind of traffic is waking: machines that write their own requests, by the billion. The Entropy Syndicate has found a new recruit."),
        L("Narrator", "The Great Bottleneck will return."),
    ]),

    ending("a3_end_pyrrhic", "Held, at a Price", "pyrrhic", "dawn", [
        L("Narrator", "Beacon bends through the Conjunction. Some trades wait hours; a few never complete. The worlds grumble, and keep trading."),
        L("Rhea Failover", "We held. I'm not sure how. I'd like to know how before next time."),
        L("Vera Quorum", "Read the traces while they're warm. Every squeeze told you something."),
    ], [
        L("Narrator", "As the traffic ebbs, the pressure doesn't leave. It settles, patient, into one place."),
        L("???", "You held me off with your fingertips. Rest them. I'm already sitting in your {weakest}, and I'm in no hurry."),
        L("Narrator", "Out past the forty worlds, something new is learning to send requests on its own. The Great Bottleneck will return."),
    ]),
    ending("a3_end_defeat", "The Narrowest Point", "defeat", "outage", [
        L("Narrator", "At the height of the Conjunction, Beacon stops. Not everywhere at once: one tier, then the tiers waiting on it, then the tiers waiting on those."),
        L("Otto", "The graphs aren't a cliff this time. They're a staircase. Going down."),
        L("Vera Quorum", "Every architect meets the Bottleneck eventually. The good ones learn its shape and come back."),
    ], [
        L("Narrator", "In the silence of a stalled galaxy, a vast shape settles into the narrowest gap in Beacon, and fits perfectly."),
        L("???", "Your {weakest} was always going to be my door. Come back when you've widened it. I'll find the next one."),
        L("Narrator", "Replay any act to change what Beacon becomes. The Great Bottleneck is waiting."),
    ]),
]

ACT3 = {
    "id": "act3", "order": 3, "title": "Act III: The Narrowest Point", "subtitle": "Forty worlds, one network, and something that lives wherever you are narrowest.",
    "next_act": None, "carry": True, "start": "a3_s01_blind", "start_metrics": BASE_METRICS, "start_architecture": {},
    "components": [
        {"id": "tracer", "name": "Trace Collector", "tier": "async", "capacity": 0, "blurb": "Follows each request through every service."},
        {"id": "cell", "name": "Cells", "tier": "app", "capacity": 0, "blurb": "Independent copies of Beacon, each for a slice of worlds."},
    ],
    "tactics": [
        {"id": "hold", "name": "Hold steady", "blurb": "Change nothing this round and watch where it squeezes.", "uses": 4},
        {"id": "scale", "name": "Scale a tier", "blurb": "Add 40% capacity to one tier. The budget covers this twice.", "uses": 2, "targeted": True},
        {"id": "reserve", "name": "Deploy the reserve", "blurb": "Throw the pre-provisioned reserve at one tier: +60%.", "uses": 1, "targeted": True, "requires": ["reserve_capacity"]},
        {"id": "cells", "name": "Open another cell", "blurb": "Another independent copy of Beacon takes a slice of worlds: every tier +20%.", "uses": 1, "requires": ["cells"]},
        {"id": "shed", "name": "Shed low-priority work", "blurb": "Recommendations and analytics wait. Demand drops 20% for the rest of the fight.", "uses": 1, "requires": ["priority_shedding"]},
        {"id": "degrade", "name": "Flip expensive features off", "blurb": "Feature flags turn off the heaviest features for two rounds: demand −12%.", "uses": 1, "requires": ["feature_flags"]},
    ],
    "scenes": ACT3_SCENES,
}

if __name__ == "__main__":
    for act in (ACT2, ACT3):
        (OUT / f"{act['id']}.json").write_text(json.dumps(act, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(act["id"], len(act["scenes"]), "scenes,", sum(len(s.get("choices", [])) for s in act["scenes"]), "choices")
