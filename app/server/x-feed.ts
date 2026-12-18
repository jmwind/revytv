import type { SnowDay } from '../ui/public/accuracy.ts'
import { calendarPeriod, loadAccuracy } from './accuracy.ts'
import { shiftDate } from './forecast-totals.ts'
import type { KeyValueStore } from './storage.ts'

const voices = ['Heckler', 'Baked', 'Feral'] as const
type Voice = typeof voices[number]
type Scores = Partial<Record<Voice, number>>
export type Rating = 1 | -1 | 0

export interface Draft {
  date: string
  text: string
  topic: string
  voice: Voice
  take: number
  forecast: number | null
  actual: number
}

export interface FeedState {
  drafts: Record<string, Draft>
  scores: Scores
  ratings: Record<string, Rating>
}

export interface FeedStore {
  feed(visitor: string, dates: string[]): Promise<FeedState>
  saveDrafts(drafts: Draft[]): Promise<void>
  rate(date: string, visitor: string, rating: Rating): Promise<boolean>
}

const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })

// Each row is a different joke in each of the three voices. The story is
// chosen before the voice so feedback can never change the underlying facts.
type Story = { topic: string; takes: [string, string, string][] }

function story(day: SnowDay, snow: number, week: SnowDay[], recent: Draft[]): Story {
  let date = shortDate.format(new Date(day.date))
  let [call, , , early] = day.forecasts
  if (call != null && call - snow >= 5) {
    let gap = call - snow
    return { topic: 'Powder deficit', takes: [
      [
        `RMR, where’s the other ${gap} cm? You called for ${call} cm the day before ${date}. Your board said ${snow}. I told my boss I had food poisoning for this.`,
        `I put the milk in the cupboard and the cereal in the fridge this morning and somehow I’m the second highest guy in Revy. RMR’s day-ahead call for ${date} was ${call} cm. They reported ${snow} cm.`,
        `RMR, I slept in a fucking Subaru for ${snow} cm on ${date}. The day before you had ${call} cm on the menu. I’d like my ${gap} cm and the feeling in my big toe back.`,
      ], [
        `Hey Revy, that ${call} cm you had in the forecast the day before ${date} came in at ${snow} cm. Is the other ${gap} locked behind the Ikon blackout dates?`,
        `Buddy, I saw the ${call} cm RMR called for the day before ${date}. I saw the ${snow} cm on the report. I’ve been staring at the space between those numbers for half a bag of chips.`,
        `Revy forecast ${call} cm a day out for ${date} and reported ${snow}. If anyone finds the other ${gap} cm please tell it I’m still sitting in the goddamn parking lot.`,
      ], [
        `RMR had ${call} cm down for ${date} a day ahead. The board said ${snow}. My buddy adds ${gap} cm too, but at least he has the decency to do it on Tinder.`,
        `RMR’s day-ahead forecast for ${date} was ${call} cm. Report said ${snow} cm. Did you guys measure the same flake on every lap or did I miss a whole mountain?`,
        `${call} cm in Revy’s day-ahead forecast for ${date}. ${snow} cm on the board. I waxed the big sticks and shaved my moustache for a snorkel seal. You owe me ${gap} cm and a moustache.`,
      ],
    ] }
  }
  if (early != null && call != null && early - snow >= 10 && early - call >= 10) {
    let fade = `RMR had ${early} cm for ${date} four days out, ${call} cm a day out. They reported ${snow} cm.`
    return { topic: 'Vanishing act', takes: [
      [
        `Congrats to everyone who skied the screenshot. ${fade}`,
        `${fade} I left that forecast alone with a lighter and a bag of Doritos for five minutes.`,
        `I want a refund on the sick day I wasted refreshing this shit. ${fade}`,
      ], [
        `Revy, you can’t keep sending me nudes of storms you have no intention of meeting up with. ${fade}`,
        `Watched the snow melt right off my phone, man. ${fade} Put it in rice or what?`,
        `${fade} Meanwhile some poor bastard in Calgary is already three gas stations into the drive.`,
      ],
    ] }
  }
  let previous = week.at(-2)
  let prior = previous?.forecasts[0]
  if (call != null && snow - call >= 10 && recent.at(-1)?.topic !== 'Double take'
      && previous?.actual != null && prior != null && previous.actual - prior >= 10
      && previous.date === shiftDate(day.date, -1)) {
    let start = shortDate.format(new Date(previous.date))
    let pair = `Revy’s day-ahead forecasts for ${start} and ${date} added up to ${prior + call} cm. They reported ${previous.actual + snow} cm over the two days.`
    return { topic: 'Double take', takes: [
      [
        `${pair} Blink twice if you’re just trying to keep Calgary home.`,
        `I did the math on a hash brown. ${pair} I ate the math. You’ll have to trust me.`,
        `Whoever’s lowballing the snow to keep the Stoke line short, I owe you a case. ${pair}`,
      ], [
        `Found the guy who tells his buddies it’s tracked out while he’s still on first chair. He writes the forecast. ${pair}`,
        `I just used my phone flashlight to look for my phone and even I think this math is fucked. ${pair}`,
        `${pair} If you stayed in bed, thank you for your service. I skied your share.`,
      ],
    ] }
  }
  if (week.length === 7 && week.every((d, i) => d.actual != null && d.date === shiftDate(day.date, i - 6))) {
    let total = week.reduce((n, d) => n + d.actual!, 0)
    if (total >= 40 && snow > 0 && !recent.slice(-6).some(d => d.topic === 'Seven days')) {
      let tally = `${snow} cm at Revy on ${date} makes ${total} cm in seven snow reports.`
      return { topic: 'Seven days', takes: [
        [
          `${tally} My boot liners are legally a wetland. Ducks Unlimited just put up a sign.`,
          `${tally} I just tried to unlock my apartment with my lift pass. Twice. Second time I held it flatter.`,
          `${tally} Please send two new quads and one of those little forks for getting a toenail out of a ski boot.`,
        ], [
          `${tally} My boss has started ending his texts with a period.`,
          `What day is it? Why is there a burrito in my hood? ${tally} That clears up one of those.`,
          `I’ve got one dry sock and I’m saving it for a special occasion. ${tally}`,
        ],
      ] }
    }
  }
  if (call != null && snow - call >= 5) {
    let extra = snow - call
    return { topic: 'Bonus snow', takes: [
      [
        `Revy called for ${call} cm a day out and reported ${snow} on ${date}. Whoever hid those extra ${extra} cm from the group chat is a goddamn local hero.`,
        `Ordered ${call} cm off Revy’s day-ahead forecast for ${date}. Got ${snow} cm. I’m too stoned to go back to the counter so I guess I’ll keep it.`,
        `RMR said ${call} cm a day out for ${date}. Then ${snow} cm showed up. I went from “one lap” to “can someone feed my dog” real quick.`,
      ], [
        `RMR, you sneaky bastards. ${call} cm in the day-ahead forecast for ${date}, ${snow} cm on the board. Who were you saving the good stuff for?`,
        `Read Revy’s ${call} cm forecast the day before ${date}. Woke up to a ${snow} cm report. Took me a full bowl to realize the screen wasn’t scrolling.`,
        `Revy called for ${call} cm a day out. ${date} turned up with ${snow} cm and kicked the door in. Sorry about your 9 a.m., Greg. I’m in Greely.`,
      ], [
        `Day-ahead call at Revy for ${date} was ${call} cm. The board said ${snow}. That’s the last time I let a website talk me out of sleeping in a parking lot.`,
        `Revy had ${call} cm in the forecast a day out for ${date}. They reported ${snow} cm. That’s ${extra} cm of free weed. Snow. Shit.`,
        `Revy gave us ${snow} cm on ${date} after calling for ${call} a day out. That noise was me throwing my laptop back in the closet like it owed me money.`,
      ],
    ] }
  }
  if (snow === 0) {
    let zero = `Revy reported 0 cm on ${date}.`
    return { topic: 'Diddly squat', takes: [
      [
        `${zero} Freshest tracks on the mountain are the ones I left dragging my ass back to bed.`,
        `Bro I watched it snow on the webcam for ten minutes. One flake. Dead pixel. ${zero}`,
        `${zero} Fine. Get the skinny skis. I’m gonna carve my legal name into Snow Rodeo.`,
      ], [
        `Powder update for ${date} at Revy. 0 cm. The banana bread in my jacket pocket has more of a base.`,
        `${zero} The only thing getting freshly baked in Revelstoke this morning is… hang on, what was the question?`,
        `${zero} Somebody tell the groomer crew I love them. I’d do it myself but they’re asleep like a bunch of beautiful vampires.`,
      ], [
        `${zero} I got up at 5:30 to learn I could’ve slept till 10.`,
        `${zero} I could hear the corduroy from my kitchen. Turns out I was wearing the pants.`,
        `0 cm at Revy on ${date}. With a heavy heart I am announcing my return to employment.`,
      ],
    ] }
  }
  if (call === snow) {
    let exact = `Revy called for ${call} cm a day out and reported exactly ${snow} cm on ${date}.`
    return { topic: 'Called it', takes: [[
      `${exact} I had a whole rant typed up. Pretty selfish of them, honestly.`,
      `${exact} I checked three times. Once with each eye and once with both.`,
      `${exact} Holy shit. Somebody put that forecast in a little frame at the top of the gondy.`,
    ]] }
  }
  let fresh = `${snow} cm of new snow at Revy on ${date}.`
  return { topic: 'Fresh snow', takes: [
    [
      `${fresh} Enough for a grown man to put on $1,200 boots and walk across a parking lot like a freshly neutered dog.`,
      `${fresh} I’m standing in the kitchen in goggles wondering why the toast looks so fucking orange.`,
      `${fresh} I’m at the gondy with a pocket full of bacon and absolutely no plan for getting home.`,
    ], [
      `${fresh} My buddy says he knows a stash. It’s the same stash he showed everyone on Instagram, so bring a number.`,
      `${fresh} Got so excited I waxed the same ski twice. Left one’s gonna be fast as hell.`,
      `“Take it easy on the first lap.” Yeah man, for sure. ${fresh} See you at the bottom of the Ripper with one pole.`,
    ], [
      `${fresh} My out-of-office says limited access to email. I have five bars on the chair. I’m just a liar.`,
      `${fresh} Packed a sandwich for the chair. Ate it while I was looking for the bag to put it in.`,
      `${fresh} My boots are buckled, the truck’s running and I’m yelling LOT ONE at a dog who doesn’t drive.`,
    ],
  ] }
}

export function draftDay(days: SnowDay[], recent: Draft[], scores: Scores): Draft | null {
  let day = days.at(-1)
  if (!day || day.actual == null) return null
  let { topic, takes } = story(day, day.actual, days.slice(-7), recent)
  let choices = takes.flatMap((row, take) => voices.map((voice, i) => ({ voice, take, text: row[i]! })))
  // Prefer unused jokes, then weight the rotation by net votes. A voice
  // can fall out of favour without ever disappearing from the ballot.
  let last = recent.slice(1 - choices.length)
  let pool = choices.filter(c => !last.some(d => d.topic === topic && d.voice === c.voice && d.take === c.take))
  let seed = Date.parse(day.date) / 86400000
  let weight = (v: Voice) => Math.max(1, Math.min(9, 3 + (scores[v] ?? 0) * 2))
  let pick = seed % pool.reduce((n, c) => n + weight(c.voice), 0)
  let selected = pool.find(c => (pick -= weight(c.voice)) < 0)!
  return { date: day.date, actual: day.actual, forecast: day.forecasts[0] ?? null, topic, ...selected }
}

export async function loadFeed(db: FeedStore, visitor: string, now = new Date(), archive?: KeyValueStore) {
  let period = calendarPeriod(new URLSearchParams(), now)
  let dates = Array.from({ length: 14 }, (_, i) => shiftDate(period.end, i - 13))
  let state = await db.feed(visitor, dates)
  // A saved latest draft means we've already checked the window. Gaps
  // in the archive get another look on the next report day.
  if (!state.drafts[period.end]) {
    // Use Audit’s validated, completed days, including six context days
    // for the first weekly total. Never scrape the resort on a feed read.
    let days = await loadAccuracy({ ...period, start: shiftDate(dates[0]!, -6) }, archive)
    let pending: Draft[] = []
    let recent: Draft[] = []
    for (let [i, day] of days.entries()) {
      if (day.date < dates[0]!) continue
      let draft = state.drafts[day.date]
      if (!draft) {
        draft = draftDay(days.slice(0, i + 1), recent, state.scores) ?? undefined
        if (draft) pending.push(draft)
      }
      if (draft) recent.push(draft)
    }
    if (pending.length) {
      await db.saveDrafts(pending)
      // A concurrent first read may have saved a draft before us.
      state = await db.feed(visitor, dates)
    }
  }
  let drafts = dates.reverse().flatMap(date => state.drafts[date] ?? [])
  return { drafts, ratings: state.ratings }
}
