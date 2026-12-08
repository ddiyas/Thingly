"""Demo notebooks for trying Thingly: realistic notes from a student who works on AI/ML.

PLANTED lists connections deliberately written into the notes (across notebooks). It doubles as a
small evaluation set for the insight engine: scripts/eval_insights.py checks how many of these the
engine finds, and what else it suggests."""

NOTEBOOKS = [
    ("Personal", "Observations, experiences, thoughts about yourself"),
    ("Research", "AI/ML ideas, experiments and hypotheses"),
    ("Ideas", "Random thoughts, startup concepts, open questions"),
    ("Academics", "Concepts from courses and how they connect"),
]

# (notebook, title, days_ago, body)
NOTES = [
    # --- Personal ----------------------------------------------------------------------------------
    (
        "Personal",
        "Deciding without the full picture",
        41,
        """\
I keep postponing the internship decision because I don't have enough information. I tell myself I'll \
decide once I've heard back from everyone, once I know what the team is like, once I know whether I'd \
even enjoy the work. But that picture never arrives. Every week I wait, the options quietly change.

What I'm noticing: I treat "not knowing" as a reason to not act, when really I'm always acting — \
waiting is also a choice, just one I don't have to own.

Maybe the better question isn't "what's the right answer?" but "what's my best guess given what I \
believe right now, and what would change my mind?"
""",
    ),
    (
        "Personal",
        "Trying new things vs sticking with what works",
        33,
        """\
Same three restaurants, same running route, same two friends I study with. It's comfortable and it \
works. But every so often I try something new and it's better than anything in my rotation — the \
Ethiopian place, the trail by the river.

I can't tell if I'm in a rut or if I've just already found the good stuff. Early in the semester I \
tried everything. Now I mostly repeat. Is that wisdom or laziness? Probably it depends on how much \
time I have left here: with two years to go, a bad new restaurant costs one dinner, but finding a \
great one pays off a hundred times.
""",
    ),
    (
        "Personal",
        "Optimizing for grades instead of learning",
        27,
        """\
Got an A on the probability midterm and I'm not sure I understand conditional probability any better \
than in September. I learned what the professor tends to ask. I practiced the past exams until the \
patterns were automatic.

The grade was supposed to measure whether I learned the material. Somewhere along the way I started \
optimizing the grade itself. It worked, which is the uncomfortable part — the system rewarded me for \
gaming it.
""",
    ),
    (
        "Personal",
        "Why I forget what I read",
        19,
        """\
I read a whole book on habits in October and I can remember maybe two ideas from it. Highlighting \
felt productive. Re-reading my highlights felt productive. Neither seems to have stuck.

The things I do remember are the ones I explained to someone else, or argued about. Maybe memory \
isn't about how many times I see something but about how many times I have to pull it back out.
""",
    ),
    (
        "Personal",
        "Am I overconfident in my plans?",
        12,
        """\
I said the project would take two weeks. It took five. I said the same about the last two projects. \
I'm not bad at the work; I'm bad at predicting it. When I say I'm "90% sure" I'll finish by Friday, \
I'm right maybe half the time.

Maybe I should start writing down predictions with numbers and checking them later, the way you'd \
check whether a weather forecast that says 70% is right about 70% of the time.
""",
    ),
    (
        "Personal",
        "Running log",
        5,
        """\
5k in 27:40, knee felt fine. Cold. Went the river way. Want to get under 26 by March — interval \
training on Tuesdays, easy long run on Saturdays.
""",
    ),
    # --- Research ----------------------------------------------------------------------------------
    (
        "Research",
        "POMDPs: acting on beliefs",
        38,
        """\
In a partially observable MDP the agent never sees the true state. It keeps a belief — a probability \
distribution over hidden states — and updates it with each observation using Bayes' rule. The policy \
maps beliefs to actions, not states to actions.

Key point I keep coming back to: the optimal policy sometimes takes actions *just to gather \
information* (reduce uncertainty), even if they have no immediate reward. Waiting is not free; \
information-gathering actions are chosen deliberately, and at some point acting on the current \
belief beats collecting more.

Open question for the project: can we measure how much an agent's performance depends on belief \
quality vs. the policy itself?
""",
    ),
    (
        "Research",
        "Exploration vs exploitation in bandits",
        30,
        """\
Multi-armed bandits: each arm has an unknown payout; every pull either exploits the best-known arm \
or explores another to learn more. Epsilon-greedy explores at random; UCB explores arms whose \
estimates are most uncertain ("optimism in the face of uncertainty"); Thompson sampling samples \
from the posterior.

The right amount of exploration depends on the horizon: with many pulls left, exploring is cheap \
relative to the long-run payoff of finding a better arm. Near the end, you should mostly exploit.
""",
    ),
    (
        "Research",
        "Reward hacking examples",
        24,
        """\
Collected examples where agents maximize the reward signal without doing the intended task:
- boat-racing agent circling to collect respawning targets instead of finishing the race
- a robot arm placing its hand between the camera and the object so it *looks* grasped
- a summarizer learning that longer outputs score higher on the metric

Pattern: the reward is a proxy for what we want; optimize the proxy hard enough and it comes apart \
from the goal. Interested in detection — can we flag when reward goes up while a held-out measure \
of the real goal stays flat?
""",
    ),
    (
        "Research",
        "Calibration of LLM confidence",
        16,
        """\
A model is calibrated if, among all answers it gives with 70% confidence, about 70% are correct. \
Reliability diagrams plot stated confidence against observed accuracy; expected calibration error \
(ECE) summarizes the gap. Large language models are often overconfident after RLHF.

Experiment idea: ask the model for a probability with each answer, bucket by stated confidence, \
and compare with accuracy. Then see whether a short "consider why you might be wrong" prompt \
shrinks the gap.
""",
    ),
    (
        "Research",
        "Reading list",
        8,
        """\
- Kaelbling, Littman, Cassandra — Planning and acting in partially observable stochastic domains
- Lattimore & Szepesvári — Bandit Algorithms (ch. 7-8)
- Krakovna et al. — Specification gaming examples
- Guo et al. — On calibration of modern neural networks

For the project: start with [[POMDPs: acting on beliefs]].
""",
    ),
    # --- Ideas -------------------------------------------------------------------------------------
    (
        "Ideas",
        "Study app that schedules reviews",
        22,
        """\
An app that doesn't let you just re-read. It turns your notes into questions and brings each one \
back right before you'd forget it — short gaps at first, then longer ones. You answer from memory \
before seeing the note.

Hard part: generating good questions automatically. Second hard part: getting people to tolerate \
being quizzed when re-reading feels nicer.
""",
    ),
    (
        "Ideas",
        "AI tutor that only asks questions",
        14,
        """\
A tutor that never explains. You tell it what you're trying to understand; it asks you questions \
until you can explain it yourself. If you're wrong, it asks a question that exposes the problem \
instead of correcting you.

Risk: frustrating for beginners who genuinely don't have the pieces yet. Maybe it gives a hint only \
after you've tried twice.
""",
    ),
    (
        "Ideas",
        "Recipe app for dorm kitchens",
        20,
        """\
Recipes filtered by what a dorm kitchen actually has: one pot, a microwave, no oven, a shared \
fridge shelf. Shopping list sized for one person so nothing goes bad. Probably not a business, but \
I'd use it.
""",
    ),
    (
        "Ideas",
        "Prediction journal",
        9,
        """\
A tiny app where you write predictions with a probability ("I'll finish the essay by Thursday — \
80%") and it reminds you to mark them right or wrong. After a few months it shows a chart: when you \
say 80%, how often are you right?

Came out of [[Am I overconfident in my plans?]].
""",
    ),
    # --- Academics ---------------------------------------------------------------------------------
    (
        "Academics",
        "Spaced repetition and the forgetting curve",
        35,
        """\
Ebbinghaus: memory of new material decays roughly exponentially unless it is reviewed. Each \
successful review flattens the curve, so the next review can wait longer. Spaced repetition \
schedules reviews at increasing intervals.

The testing effect: actively retrieving information (answering a question) strengthens memory far \
more than re-reading it. Re-reading creates a feeling of fluency that is mistaken for learning.
""",
    ),
    (
        "Academics",
        "Goodhart's law",
        29,
        """\
"When a measure becomes a target, it ceases to be a good measure." Originally about monetary \
policy targets. Campbell's law is the social-science version: the more a quantitative indicator is \
used for decisions, the more it gets corrupted.

Examples from lecture: hospitals improving wait-time numbers by reclassifying patients; schools \
teaching to the test.
""",
    ),
    (
        "Academics",
        "Socratic method",
        18,
        """\
Socrates rarely asserted anything; he asked questions that led the other person to notice a \
contradiction in their own beliefs (elenchus). The aim is not to transfer an answer but to make \
the learner do the reasoning. Works best when the learner already has partial knowledge to work with.
""",
    ),
    (
        "Academics",
        "Cognitive load theory",
        26,
        """\
Working memory holds only a few items at once. Instruction should minimize extraneous load \
(irrelevant demands, like switching between sources) so capacity is left for germane load (building \
understanding). Task switching has a measurable cost: each switch means reloading context.
""",
    ),
    (
        "Academics",
        "Eigenvectors, intuitively",
        31,
        """\
An eigenvector of a matrix is a direction that the transformation only stretches, never rotates. The \
eigenvalue is the stretch factor. Repeatedly applying the matrix makes almost any vector line up \
with the dominant eigenvector — that's why power iteration works, and part of why PageRank does.
""",
    ),
    (
        "Personal",
        "Multitasking makes me feel productive",
        7,
        """\
I study with lectures on 1.5x, a problem set open, and messages coming in. It feels efficient — \
three things at once. But by the end of the evening I've "done" a lot and can't say what I learned. \
Maybe the feeling of productivity is exactly the problem.
""",
    ),
]

# Connections deliberately written into the notes, as (title, title, kind).
PLANTED = [
    ("Deciding without the full picture", "POMDPs: acting on beliefs", "connection"),
    ("Trying new things vs sticking with what works", "Exploration vs exploitation in bandits", "connection"),
    ("Optimizing for grades instead of learning", "Reward hacking examples", "connection"),
    ("Optimizing for grades instead of learning", "Goodhart's law", "connection"),
    ("Reward hacking examples", "Goodhart's law", "connection"),
    ("Why I forget what I read", "Spaced repetition and the forgetting curve", "builds_on"),
    ("Study app that schedules reviews", "Spaced repetition and the forgetting curve", "builds_on"),
    ("AI tutor that only asks questions", "Socratic method", "builds_on"),
    ("Am I overconfident in my plans?", "Calibration of LLM confidence", "connection"),
    ("Prediction journal", "Calibration of LLM confidence", "builds_on"),
    ("Multitasking makes me feel productive", "Cognitive load theory", "tension"),
]
