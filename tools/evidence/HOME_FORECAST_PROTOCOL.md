# Can a small model narrow the apartment’s action search?

This is a dated repository plan for a **simulator experiment**. It precedes training and scoring. The developer knows the equations, has inspected example menus and has profiled the existing controller. This is not an independent registration. See [the original plan](../../docs/35-training-plan.md#집에서의-행동-선택) and the [exact planner](../atlas/HOME.md#autoplay).

## Task

At one decision in the 3D apartment, each candidate includes the walk to a reachable place, one action and awake rest to a common 30-minute horizon. Predict seven simulator readings at this horizon. Rank the candidates under the original game costs. We ask whether providing **one shared simulated rest trajectory’s endpoint** improves a small history model’s ability to select a short list for exact scoring.

No player logs, survey observations, patient data or sensors enter training. This tests imitation of a software model, including its assumptions. Successful imitation cannot validate its physiology or say what a real person would choose.

## Splits

Use Node.js and the versioned apartment solver. Generate 4,096 training and 512 development decisions, plus 512 ordinary and 1,024 challenge decisions. Use independent pseudorandom streams starting at 20261223 through 20261226 in that order. Each start has its own synthetic adult and entire prior history. Keep all candidates together. Reject duplicated profile signatures across splits. Do not select test cases by losses, rankings, prices or outcomes. Use 60-minute game sessions at the decision point. Score the first choice without merging subsequent rests.

Vary mass, age, height, resting pulse and glucose, fitness, waking hours, initial room, clock, location, pending metres, window, ventilation, humidity, air speed, thermal sweating mode and the game goals. Generate prior drinking, partial or complete meals, exercise, voids, quiet time or combinations. Include whole minutes crossing the 75 m boundary. Keep sufficient event slots to score the menu. Use the ordinary game without the optional diary for the main experiment.

* **Training, development and ordinary test** use temperatures 20–31°C. Exclude packaged chocolate pie (`pie`) and apple (`apple`) from past and offered foods.
* **Challenge** uses 32–36°C. Offer those two foods alongside non-food options. Set a carbohydrate target high enough to offer a serving after recent intake. At least half the challenge starts follow an indoor cycling bout. Report both composition and coverage. This tests a joint shift. It cannot isolate temperature from food or activity effects.

## Information at prediction time

Use the adult profile, room and current body readings, the last 40 minutes sampled every five minutes through the current reading, and candidate inputs. These may include known walk timing, activity features, nutrients, power, duration and exchange rate. No outcome of the candidate action may enter the features. Hide scores, rank, order, game targets, other candidates' actions, identities and scripted labels from the regressor. All candidates in the anchored model receive the same quiet-rest endpoint. Explicitly count this as a full solver call.

Predict changes in activity energy (kcal), net fluid change (mL), bladder volume (mL), CO₂ (ppm), sleep pressure (percentage points), blood glucose (mg/dL) and pulse (bpm). The game uses the first five and exact carbohydrate accounting. Leave deterministic serving, timing, walking, dish, window and hand-washing rules outside the learned model. Keep the same cost expression and deterministic tie order across methods. No predictions enter saved records.

## Estimators

Compare current-value persistence, quiet rest for all options, ridge regression, a feed-forward model using the last observation, a gated recurrent unit (GRU) over the short history, and the same GRU with the shared rest endpoint. The first two are action-blind for the seven numeric targets. Use residuals relative to current readings, except for the anchored network which predicts deviations from rest. Use one exact anchor for the latter, also when the final proposal is to stay in place. Include a rest-centred linear model as an additional check. Preprocessing shared across rows must use only the training split.

Use CPU training, initialization seed 20261223, a 16-unit recurrent state and a small two-hidden-layer network. Optimize a smooth absolute error on scaled targets. Fit at most 60 epochs. Choose the checkpoint by lowest development error with equal weighting of decisions. Tune code and diagnose learning on training and development only. Freeze scoring code and weights before computing either held-out result. Report any deviations.

## Evaluation and release rule

Rank the full menu. Take the **three** highest ranked non-wait options and the wait reference, regardless of its rank. Re-score just this set with the exact simulator. A hit means the same final action as in the exhaustive ranking, including the serving or setting. Break ties using invitation order. Regret is the exact game cost of the selected candidate minus the exact optimum. Include decisions with few options. Count unique solver calls including the anchor, and separate the model's unaided first choice from this recheck.

The primary comparison is mean exact regret of the anchored GRU short list minus that of the unanchored GRU short list on the challenge. Negative favors the anchor. Use a paired percentile interval from 10,000 resamples of whole decisions with NumPy seed 20261223. Also report the hit rates, average and 95th-percentile regret, call count and per-channel mean absolute forecast error. Average rows within a decision before averaging decisions. Report ordinary and challenge scores separately. Time the JavaScript implementation on CPU, including routing and finalist checks. Timing is descriptive and has no release threshold.

Only offer **optional** learned screening if the anchored GRU reaches at least 97% exact agreement, mean regret at most 0.01 game units and at least 50% fewer solver calls on **each** test. Otherwise keep exhaustive decisions and offer the model only for comparison. Even if the criterion passes, retain exhaustive search by default, use it outside the supported domain and on missing or invalid output, and execute only checked actions. Exercise a separate set of 3-hour games for continuity, time bounds, route accounting, plate reuse, and save and replay consistency. Never allow a learned endpoint to replace an actual body or room state.
