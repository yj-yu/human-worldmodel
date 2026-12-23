# Does a waist rotation clock survive rendering and duration error?

Follow-up to [the HAPT timing analysis](BED.md). We have already seen its held-out results, both fitted profiles, and the release `5037a1b` geometry. The cumulative amount of the drawn trunk's rotation diverged by as much as 14.6 percentage points from the input curve when sampled at 500 intervals. This is a post hoc analysis, recorded before evaluating these new contrasts on the test signals. It cannot be an independent replication.

## Hold geometry fixed

Evaluate the actual motion through the world-space trunk orientation registered by the actor for internal anatomy. The sensor is at the waist. This comparison concerns timing of rotation alone. The avatar is not a kinematic reconstruction of the participants.

On a grid of 400 intervals within each transfer, compute the shortest rotation between consecutive frames, accumulate and divide by the total. Check convergence by dropping alternate frames and by comparing the transform to the one derived from the authored yaw, bend and lean. The old renderer used input timing fraction F directly as a pose parameter (1 − F for the return). Reparameterize the same path by its accumulated angular distance. Blend the inverse smoothly at nearly stationary endpoints. Set the blend using only the authored path and training clocks. Keep the training curves, durations, room and hand targets fixed.

## Comparisons in seconds

Use all original held-out bouts and labels. Preserve the raw 50 Hz progress knots. Align the onset at zero, interpolate each cumulative curve linearly and hold it at 1 after it ends. Integrate the absolute difference exactly over time including interior crossings. This is the one-dimensional Wasserstein distance W1 between distributions of normalized rotation over time, in seconds. It includes errors in the typical **duration** as well as errors in the **shape**. Also compute the absolute difference of rotation centroids, a lower bound for W1.

Compare the new rendered trunk with the old one at the same fitted durations. Also show the frozen input clocks, pooled and reversed opposite clocks with corresponding duration rules, and straight-line and minimum-jerk progress with direction-specific durations. Give a second analysis using the actual duration of each test bout for every clock. This isolates shape with hindsight. Add the two remaining combinations of pooled or separate duration and profile so that the paired differences can be interpreted. Report both directions separately, then equally weighted. Use the same weighting of people, averaging of repeat bouts and paired percentile intervals as in the [first plan](BED_PROTOCOL.md). Recompute input and rendering contrasts at shifted boundaries as a sensitivity analysis, keeping the frozen training parameters unchanged.

Do not select a model or adjust the graphics from test outcomes. Report losses even if reducing rendering error makes a prediction worse. These scores assess time alignment. They cannot validate joint paths, contact quality, the character's sleep or the realism of a scene.
