// Frozen booth inputs. These are the two control runs and the same bounded
// timing variation that exposed the original 35-handoff regression.
export const first = [
  0, 124, 284, 366, 420, 464, 576, 630, 750, 866, 912, 1062, 1208, 1296, 1390, 1468, 1622, 1746, 1864, 2022,
  2224, 2358, 2508, 2652, 2722, 2760, 2794, 2918, 3030, 3062, 3112, 3176, 3376, 3428, 3494, 3572, 3602, 3678,
  3750, 3930, 4100, 4180, 4246, 4306
]
export const second = [
  92, 200, 258, 356, 420, 452, 590, 724, 842, 974, 1076, 1216, 1338, 1436, 1642, 1768, 1868, 1926, 1994, 2096,
  2236, 2370, 2560, 2732, 2792, 2846, 2936, 3088, 3212, 3254, 3430, 3562, 3654, 3832, 3906, 3954, 4100, 4180,
  4246, 4306
]

export function chain() {
  let random = 909
  return Array.from({ length: 35 }, (_, i) => {
    const id = i + 1
    return (id % 2 ? first : second).map(tick => {
      if (!tick || id <= 2) return tick
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      const limit = 1 + (id % 6)
      return tick + (random % (limit * 2 + 1)) - limit
    })
  })
}
