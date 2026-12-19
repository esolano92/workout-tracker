import type { Program } from '../types'
import { bikeBeastVol1, bikeBeastVol2 } from './bikeBeast'
import { kettlebellShred } from './kettlebellShred'

export const programs: Program[] = [kettlebellShred, bikeBeastVol1, bikeBeastVol2]

/** Your own plans, as programs. The store keeps this up to date. */
let customPrograms: Program[] = []

export function setCustomPrograms(list: Program[]) {
  customPrograms = list
}

export const allPrograms = (): Program[] => [...programs, ...customPrograms]

export const findProgram = (id: string): Program | undefined =>
  programs.find((p) => p.id === id) ?? customPrograms.find((p) => p.id === id)

export function getProgram(id: string): Program {
  return findProgram(id) ?? programs[0]
}
