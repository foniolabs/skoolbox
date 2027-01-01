/**
 * What the child sees during a level check.
 *
 * Two sets, so a re-check does not repeat what the child saw last time. These
 * are first drafts: practising teachers should confirm that both sets are of
 * equal difficulty and suit their pupils.
 */
import type { StepId } from './scoring'

export type ItemSetId = 'A' | 'B'
export const ITEM_SET_IDS: ItemSetId[] = ['A', 'B']

export const ITEMS: Record<ItemSetId, Record<StepId, string[]>> = {
  A: {
    paragraph: [
      'Ada has a red bag. She takes it to school. Her book is in the bag. She likes to read it.',
    ],
    story: [
      'Musa lives near the market with his mother. Every morning he helps her to arrange tomatoes on a table. One day the rain came suddenly. Musa quickly covered the tomatoes with a large sheet. His mother was very happy. In the evening she bought him a new pencil for school. Musa thanked her and went to do his homework.',
    ],
    words: ['cup', 'goat', 'house', 'water', 'book'],
    letters: ['m', 'a', 't', 's', 'k'],
    numbers1: ['3', '7', '2', '9', '5'],
    numbers2: ['14', '38', '52', '76', '91'],
    subtraction: ['52 − 27', '83 − 48'],
    division: ['859 ÷ 6'],
  },
  B: {
    paragraph: [
      'Bola has a small dog. The dog runs in the yard. It likes to play with a ball. Bola gives it food.',
    ],
    story: [
      'Hauwa and her brother went to fetch water early in the morning. On the way they saw an old man carrying a heavy basket. Hauwa asked if they could help him. They carried the basket to his house together. The man thanked them and gave them two oranges. They filled their buckets and walked home before school started.',
    ],
    words: ['pot', 'rain', 'chair', 'mother', 'fish'],
    letters: ['b', 'o', 'n', 'r', 'e'],
    numbers1: ['4', '8', '1', '6', '2'],
    numbers2: ['17', '29', '45', '63', '80'],
    subtraction: ['64 − 38', '91 − 56'],
    division: ['748 ÷ 5'],
  },
}
