/**
 * The app's own quotes (quotes.ts decides which one answers a check-up). Every one was checked against its public-domain
 * source on 2026-12-31 and is given in that source's words, so some differ from the popular version, which is often made
 * up. A line break is the verse's own; a sentence that ran on may end here with a full stop; Legge's brackets around the
 * words he supplied are left out. None tells someone in a hard moment to try harder.
 *
 * `lead`: among the plainest for its moments, so shown before the others there while neither has been seen. Every moment
 * has at least three; never one that is only for a tired day.
 *
 * `soft`: read again on 2027-01-01 as if said to someone a little low who is stuck, and it asks for nothing today: it says
 * that small things add up, or that growth is slow. shakespeare-3 was read too and left out: it opens by finding fault
 * ("How poor are they that have not patience!"). `only: "able"`: says it is all in the reader's hands, so never when life
 * is really hard.
 *
 * A key is stored with the user's marks: never change or reuse one. Add a quote only with a source you have read.
 */
import type { Quote } from "./quotes";

export const QUOTES: readonly Quote[] = [
  { key: "b:aurelius-1", needs: ["steady"], only: "mild", text: "If thou art pained by any external thing, it is not this thing that disturbs thee, but thy own judgment about it.", author: "Marcus Aurelius", source: "Meditations 8.47, tr. George Long" },
  { key: "b:aurelius-2", needs: ["steady"], text: "Do not disturb thyself by thinking of the whole of thy life.", author: "Marcus Aurelius", source: "Meditations 8.36, tr. George Long" },
  { key: "b:epictetus-1", needs: ["steady"], only: "mild", text: "Men are disturbed not by things, but by the views which they take of things.", author: "Epictetus", source: "Enchiridion 5, tr. Thomas Wentworth Higginson" },
  { key: "b:seneca-1", needs: ["steady"], lead: true, only: "mild", text: "We suffer more often in imagination than in reality.", author: "Seneca", source: "Moral Letters to Lucilius 13, tr. Richard M. Gummere" },
  { key: "b:aurelius-3", needs: ["steady"], text: "It is in thy power whenever thou shalt choose to retire into thyself.", author: "Marcus Aurelius", source: "Meditations 4.3, tr. George Long" },
  { key: "b:tzu-1", needs: ["steady"], lead: true, text: "A violent wind does not last for a whole morning; a sudden rain does not last for the whole day.", author: "Lao Tzu", source: "Tao Te Ching 23, tr. James Legge" },
  { key: "b:tzu-2", needs: ["steady"], lead: true, text: "Who can make the muddy water clear? Let it be still, and it will gradually become clear.", author: "Lao Tzu", source: "Tao Te Ching 15, tr. James Legge" },
  { key: "b:aurelius-4", needs: ["steady"], text: "Let not future things disturb thee, for thou wilt come to them, if it shall be necessary, having with thee the same reason which now thou usest for present things.", author: "Marcus Aurelius", source: "Meditations 7.8, tr. George Long" },
  { key: "b:matthew-1", needs: ["steady"], text: "Take therefore no thought for the morrow: for the morrow shall take thought for the things of itself.", author: "Matthew 6:34", source: "King James Bible" },
  { key: "b:emerson-1", needs: ["comfort"], lead: true, text: "You have done what you could; some blunders and absurdities no doubt crept in; forget them as soon as you can. To-morrow is a new day.", author: "Ralph Waldo Emerson", source: "Letter to his daughter, in J. E. Cabot, A Memoir of Ralph Waldo Emerson, vol. 2 (1887)" },
  { key: "b:burroughs-1", needs: ["comfort"], text: "I go to Nature to be soothed and healed, and to have my senses put in tune once more.", author: "John Burroughs", source: "Time and Change (1912)" },
  { key: "b:psalm-1", needs: ["comfort", "hope"], text: "Weeping may endure for a night, but joy cometh in the morning.", author: "Psalm 30:5", source: "King James Bible" },
  { key: "b:shakespeare-1", needs: ["comfort", "steady"], lead: true, text: "Come what come may,\nTime and the hour runs through the roughest day.", author: "William Shakespeare", source: "Macbeth 1.3" },
  { key: "b:muir-1", needs: ["comfort", "savour"], lead: true, text: "Nature’s peace will flow into you as sunshine flows into trees.", author: "John Muir", source: "Our National Parks (1901)" },
  { key: "b:ecclesiastes-1", needs: ["comfort", "steady"], text: "To every thing there is a season, and a time to every purpose under the heaven.", author: "Ecclesiastes 3:1", source: "King James Bible" },
  { key: "b:shakespeare-2", needs: ["comfort"], text: "And this our life, exempt from public haunt,\nFinds tongues in trees, books in the running brooks,\nSermons in stones, and good in everything.", author: "William Shakespeare", source: "As You Like It 2.1" },
  { key: "b:whitman-1", needs: ["comfort"], text: "I loafe and invite my soul,\nI lean and loafe at my ease observing a spear of summer grass.", author: "Walt Whitman", source: "Song of Myself 1, Leaves of Grass" },
  { key: "b:young-1", needs: ["comfort"], only: "tired", text: "Tired Nature’s sweet restorer, balmy Sleep!", author: "Edward Young", source: "Night Thoughts, Night First" },
  { key: "b:lubbock-1", needs: ["comfort"], lead: true, text: "Nature calms, cools, and invigorates us. She renders the mind more serene, more cheerful.", author: "John Lubbock", source: "The Use of Life (1894), ch. 4, Recreation" },
  { key: "b:dickinson-1", needs: ["hope"], lead: true, text: "Hope is the thing with feathers\nthat perches in the soul,\nand sings the tune without the words,\nand never stops at all.", author: "Emily Dickinson", source: "Poems, Second Series (1891), “Hope”" },
  { key: "b:shelley-1", needs: ["hope"], lead: true, text: "O, Wind, if Winter comes, can Spring be far behind?", author: "Percy Bysshe Shelley", source: "Ode to the West Wind (1820)" },
  { key: "b:keller-1", needs: ["hope"], lead: true, text: "Although the world is full of suffering, it is full also of the overcoming of it.", author: "Helen Keller", source: "Optimism: An Essay (1903)" },
  { key: "b:henley-1", needs: ["hope"], only: "able", text: "I am the master of my fate: I am the captain of my soul.", author: "William Ernest Henley", source: "Invictus (Echoes IV, 1875)" },
  { key: "b:nietzsche-1", needs: ["hope"], only: "able", text: "If a man knows the wherefore of his existence, then the manner of it can take care of itself.", author: "Friedrich Nietzsche", source: "The Twilight of the Idols, Maxims and Missiles 12, tr. Anthony M. Ludovici (1911)" },
  { key: "b:milton-1", needs: ["hope", "comfort"], text: "They also serve who only stand and wait.", author: "John Milton", source: "Sonnet 19, When I consider how my light is spent" },
  { key: "b:fuller-1", needs: ["hope", "comfort"], text: "It is always darkest just before the day dawneth.", author: "Thomas Fuller", source: "A Pisgah-Sight of Palestine (1650), Book II, ch. XI" },
  { key: "b:trollope-1", needs: ["persist"], text: "It’s dogged as does it. It ain’t thinking about it.", author: "Anthony Trollope", source: "The Last Chronicle of Barset (1867), ch. 61" },
  { key: "b:douglass-1", needs: ["persist"], lead: true, text: "If there is no struggle there is no progress.", author: "Frederick Douglass", source: "West India Emancipation speech, 3 August 1857" },
  { key: "b:johnson-1", needs: ["persist"], lead: true, text: "Great works are performed not by strength, but perseverance.", author: "Samuel Johnson", source: "Rasselas (1759), ch. 13" },
  { key: "b:franklin-1", needs: ["persist", "begin"], soft: true, lead: true, text: "Little strokes fell great oaks.", author: "Benjamin Franklin", source: "The Way to Wealth (1758), from Poor Richard’s Almanack" },
  { key: "b:shakespeare-3", needs: ["persist"], text: "How poor are they that have not patience! What wound did ever heal but by degrees?", author: "William Shakespeare", source: "Othello, Act 2, Scene 3" },
  { key: "b:tzu-3", needs: ["persist", "begin"], soft: true, text: "The tree which fills the arms grew from the tiniest sprout; the tower of nine storeys rose from a small heap of earth; the journey of a thousand li commenced with a single step.", author: "Lao Tzu", source: "Tao Te Ching 64, tr. James Legge (1891)" },
  { key: "b:browning-1", needs: ["persist"], text: "Ah, but a man’s reach should exceed his grasp,\nor what’s a heaven for?", author: "Robert Browning", source: "Andrea del Sarto, Men and Women (1855)" },
  { key: "b:palmer-1", needs: ["persist"], text: "If at first you don’t succeed, try, try again.", author: "T. H. Palmer", source: "Try, Try Again, in McGuffey’s Fourth Eclectic Reader" },
  { key: "b:roosevelt-1", needs: ["persist"], text: "The credit belongs to the man who is actually in the arena, whose face is marred by dust and sweat and blood; who strives valiantly; who errs, who comes short again and again.", author: "Theodore Roosevelt", source: "Citizenship in a Republic, speech at the Sorbonne, 23 April 1910" },
  { key: "b:epictetus-2", needs: ["persist"], soft: true, lead: true, text: "No great thing is created suddenly, any more than a bunch of grapes or a fig.", author: "Epictetus", source: "Discourses 1.15, tr. Thomas Wentworth Higginson (1865)" },
  { key: "b:aurelius-5", needs: ["persist"], text: "That which is a hindrance is made a furtherance to an act; and that which is an obstacle on the road helps us on this road.", author: "Marcus Aurelius", source: "Meditations 5.20, tr. George Long (1862)" },
  { key: "b:aristotle-1", needs: ["begin"], text: "Well begun is half done.", author: "Aristotle", source: "Politics, Book 5, part 4, tr. Benjamin Jowett" },
  { key: "b:horace-1", needs: ["begin"], text: "Come now, have courage to be wise: begin: You’re halfway over when you once plunge in.", author: "Horace", source: "Epistles 1.2, tr. John Conington" },
  { key: "b:seneca-2", needs: ["begin", "savour"], text: "Begin at once to live, and count each separate day as a separate life.", author: "Seneca", source: "Moral Letters to Lucilius, Letter 101, tr. Richard M. Gummere" },
  { key: "b:seneca-3", needs: ["begin"], lead: true, text: "While we are postponing, life speeds by.", author: "Seneca", source: "Moral Letters to Lucilius, Letter 1, tr. Richard M. Gummere" },
  { key: "b:carlyle-1", needs: ["begin"], lead: true, text: "Our grand business undoubtedly is, not to see what lies dimly at a distance, but to do what lies clearly at hand.", author: "Thomas Carlyle", source: "Signs of the Times, 1829" },
  { key: "b:anster-1", needs: ["begin"], text: "What you can do, or dream you can, begin it, Boldness has genius, power, and magic in it.", author: "John Anster, after Goethe", source: "Faustus, a Dramatic Mystery, 1835, Prelude at the Theatre" },
  { key: "b:widener-1", needs: ["begin", "persist"], soft: true, lead: true, text: "Do what you can, with what you’ve got, where you are.", author: "Squire Bill Widener, quoted by Theodore Roosevelt", source: "Theodore Roosevelt: An Autobiography, 1913" },
  { key: "b:franklin-2", needs: ["begin"], text: "One To-day is worth two To-morrows.", author: "Benjamin Franklin", source: "Poor Richard’s Almanack, 1757" },
  { key: "b:thoreau-1", needs: ["begin"], text: "If you have built castles in the air, your work need not be lost; that is where they should be. Now put the foundations under them.", author: "Henry David Thoreau", source: "Walden, Conclusion" },
  { key: "b:shakespeare-4", needs: ["begin"], text: "Things won are done; joy’s soul lies in the doing.", author: "William Shakespeare", source: "Troilus and Cressida, Act 1, Scene 2" },
  { key: "b:thoreau-2", needs: ["drive"], lead: true, text: "If one advances confidently in the direction of his dreams, and endeavors to live the life which he has imagined, he will meet with a success unexpected in common hours.", author: "Henry David Thoreau", source: "Walden, Conclusion" },
  { key: "b:emerson-2", needs: ["drive"], lead: true, text: "Nothing great was ever achieved without enthusiasm.", author: "Ralph Waldo Emerson", source: "Circles, Essays: First Series" },
  { key: "b:alfred-1", needs: ["drive"], lead: true, text: "To strive, to seek, to find, and not to yield.", author: "Alfred, Lord Tennyson", source: "Ulysses" },
  { key: "b:ecclesiastes-2", needs: ["drive"], text: "Whatsoever thy hand findeth to do, do it with thy might.", author: "Ecclesiastes 9:10", source: "King James Bible" },
  { key: "b:kipling-1", needs: ["drive"], text: "If you can fill the unforgiving minute\nWith sixty seconds’ worth of distance run,\nYours is the Earth and everything that’s in it.", author: "Rudyard Kipling", source: "If—, Rewards and Fairies, 1910" },
  { key: "b:emerson-3", needs: ["drive"], text: "Self-trust is the first secret of success.", author: "Ralph Waldo Emerson", source: "Success, Society and Solitude, 1870" },
  { key: "b:addison-1", needs: ["drive"], text: "’Tis not in mortals to command success,\nBut we’ll do more, Sempronius—we’ll deserve it.", author: "Joseph Addison", source: "Cato, Act 1" },
  { key: "b:roosevelt-2", needs: ["drive"], lead: true, text: "Far better it is to dare mighty things, to win glorious triumphs, even though checkered by failure.", author: "Theodore Roosevelt", source: "The Strenuous Life, 1899" },
  { key: "b:chesterfield-1", needs: ["drive"], text: "Whatever is worth doing at all, is worth doing well.", author: "Lord Chesterfield", source: "Letters to His Son, 1746" },
  { key: "b:emerson-4", needs: ["drive"], text: "The world is all gates, all opportunities, strings of tension waiting to be struck.", author: "Ralph Waldo Emerson", source: "Resources, Letters and Social Aims" },
  { key: "b:whitman-2", needs: ["savour"], high: true, lead: true, text: "I am larger, better than I thought,\nI did not know I held so much goodness.", author: "Walt Whitman", source: "Song of the Open Road, Leaves of Grass" },
  { key: "b:stevenson-1", needs: ["savour"], text: "The world is so full of a number of things,\nI’m sure we should all be as happy as kings.", author: "Robert Louis Stevenson", source: "Happy Thought, A Child’s Garden of Verses" },
  { key: "b:emerson-5", needs: ["savour"], lead: true, text: "Write it on your heart that every day is the best day in the year.", author: "Ralph Waldo Emerson", source: "Works and Days, Society and Solitude, 1870" },
  { key: "b:herrick-1", needs: ["savour"], text: "Gather ye rosebuds while ye may,\nOld time is still a-flying.", author: "Robert Herrick", source: "To the Virgins, to Make Much of Time, Hesperides" },
  { key: "b:tzu-4", needs: ["savour"], lead: true, text: "He who is satisfied with his lot is rich.", author: "Lao Tzu", source: "Tao Te Ching 33, tr. James Legge" },
  { key: "b:keats-1", needs: ["savour"], text: "A thing of beauty is a joy for ever.", author: "John Keats", source: "Endymion, Book 1" },
  { key: "b:aurelius-6", needs: ["savour"], text: "Think not so much of what thou hast not as of what thou hast.", author: "Marcus Aurelius", source: "Meditations 7.27, tr. George Long" },
  { key: "b:wordsworth-1", needs: ["savour"], text: "For oft, when on my couch I lie\nIn vacant or in pensive mood,\nThey flash upon that inward eye\nWhich is the bliss of solitude;\nAnd then my heart with pleasure fills,\nAnd dances with the daffodils.", author: "William Wordsworth", source: "I Wandered Lonely as a Cloud" },
  { key: "b:thoreau-3", needs: ["savour"], text: "If the day and the night are such that you greet them with joy, and life emits a fragrance like flowers and sweet-scented herbs, is more elastic, more starry, more immortal,—that is your success.", author: "Henry David Thoreau", source: "Walden, Higher Laws" },
];
