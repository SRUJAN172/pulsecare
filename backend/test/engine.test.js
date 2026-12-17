import test from "node:test";import assert from "node:assert/strict";
import {planReminder,chooseStrategy,rewardFor} from "../src/engine.js";
test("reminder time is clamped to clinician window",()=>{const p=planReminder({prescribedTime:"05:30",windowStart:"07:00",windowEnd:"21:00",strategy:"early_15"});assert.equal(p.time,"07:00");assert.equal(p.clamped,true)});
test("time critical medicine never moves",()=>{const p=planReminder({prescribedTime:"14:00",windowStart:"12:00",windowEnd:"16:00",timeCritical:true,strategy:"early_15"});assert.equal(p.time,"14:00")});
test("meal strategy uses meal time only inside safety clamp",()=>{const p=planReminder({prescribedTime:"14:00",mealTime:"13:00",windowStart:"12:00",windowEnd:"16:00",strategy:"meal_matched"});assert.equal(p.time,"13:00")});
test("strategy selector returns one of four defined strategies",()=>{assert.ok(["on_time_gentle","meal_matched","early_15","on_time_plus_nudge"].includes(chooseStrategy([])))});
test("reward mapping reflects early, late and skipped outcomes",()=>{const at=new Date("2026-12-17T10:10:00Z"),due=new Date("2026-12-17T10:00:00Z");assert.equal(rewardFor("taken",at,due),1);assert.equal(rewardFor("taken",new Date("2026-12-17T10:50:00Z"),due),.5);assert.equal(rewardFor("skipped",at,due),0);assert.equal(rewardFor("deferred",at,due),null)});
