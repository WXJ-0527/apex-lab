# Apex Lab

[**Run the simulation**](https://wxj-0527.github.io/apex-lab/) · [中文](../README.md) · [Read the engine](../src/engine.js)

Train 48 neural drivers from random weights in your browser. Each car sees seven distances to the edge of the road and its own speed. It has no map or waypoints. Trace a new circuit, freeze a driver, and see whether the policy transfers.

[![The leading car, its seven sensor rays, the active neural network and training history](training.png)](https://wxj-0527.github.io/apex-lab/)

## Try an experiment

1. Choose **8×** to accelerate training. The lime car leads the surviving population. The dotted end of the graph is the current, unfinished generation.
2. Select **保存模型** to save the best driver. Choose **模型库 → 测试** to race it on every available circuit with its weights frozen. The bundled model is called **全能车手**.
3. Click the circuit name, then **绘制赛道**. Place at least four points in driving order to define a closed circuit. Choose **从零训练** to restart from random weights or **带模型训练** to seed the new population with the best driver.
4. The model library can import and export JSON. The chart downloads completed generations as CSV. Save before refreshing the page. Models stay in the browser unless you export them.

The interface is in Chinese. Press Space to pause, 1–4 to select speed, F to expand the circuit and Escape to return.

## Under the hood

The 8 → 6 → 2 tanh network has 68 trainable parameters. Every 1/60 of a simulated second, the car measures road clearance in a 180° fan and chooses steering and throttle. Cars are ranked by maximum continuous forward progress, breaking ties by time. The top three survive unchanged. The remaining slots get mutated descendants of the top quarter, with an 8% chance of a random newcomer per slot.

The bundled checkpoint was trained on Canyon for 13 generations with seed 42. We selected it after evaluating transfer across all three tracks. Frozen lap times were **12.25 s** on Ridge, **16.67 s** on Canyon and **15.35 s** on Harbor. These are simulated times on tracks used for model selection. Use the editor to test unseen courses.

## Reproduce

Use Node.js 20 or newer. The application has no third-party dependencies.

```sh
git clone https://github.com/WXJ-0527/apex-lab.git
cd apex-lab
npm start
```

Visit [127.0.0.1:4173](http://127.0.0.1:4173). In another terminal, run the following commands from the project directory.

```sh
npm test
npm run benchmark
npm run benchmark -- 20 123
node scripts/train-champion.js
```

The benchmark accepts a generation count and a seed. With the defaults of 10 generations and seed 42, separate populations first finished Ridge, Canyon and Harbor in generations 3, 5 and 7. The last command retrains the bundled model and overwrites `src/champion.js` only after it completes all three circuits.

This is a simplified teaching simulation. Exported models preserve the policy and optional custom circuit. Resuming from a model starts a new population and a fresh history.
