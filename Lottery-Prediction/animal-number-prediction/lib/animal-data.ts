/**
 * Official Lao MWF Lottery — 40-Animal Mapping
 *
 * Source: Official lottery chart (corrected bilingual version)
 *
 * Number rule:
 *   Animal  0 (Centipede) → three numbers: 00, 20, 60
 *   Animals 1–19          → three numbers each: [id, id+40, id+80]
 *   Animals 21–40         → two  numbers each:  [id, id+40]
 *   (No animal with id=20)
 *
 * imageUrl → /images/animals/{id}.png  (cropped from official chart)
 */

export interface Animal {
  id: number;
  name: string;       // English name
  laoName: string;    // Lao script name (from official chart)
  thaiName: string;   // Thai name
  emoji: string;
  numbers: number[];  // last-two-digit values that map to this animal (0 = "00")
  imageUrl: string;
}

export const animals: Animal[] = [
  // ── Animal 0 — Centipede (special: 00 / 20 / 60) ─────────────────────────
  { id:  0, name: "Centipede",   laoName: "ຂີ້ເຂັບ",       thaiName: "ตะขาบ",        emoji: "🐛", numbers: [0, 20, 60], imageUrl: "/images/animals/0.png?v=4"  },

  // ── Animals 1–19 (three numbers each: id / id+40 / id+80) ────────────────
  { id:  1, name: "Small Fish",  laoName: "ປານ້ອຍ",         thaiName: "ปลาเล็ก",      emoji: "🐟", numbers: [1,  41, 81], imageUrl: "/images/animals/1.png?v=4"  },
  { id:  2, name: "Shellfish",   laoName: "ຫອຍ",             thaiName: "หอย",           emoji: "🐚", numbers: [2,  42, 82], imageUrl: "/images/animals/2.png?v=4"  },
  { id:  3, name: "Goose",       laoName: "ຫ່ານ",            thaiName: "ห่าน",          emoji: "🪿", numbers: [3,  43, 83], imageUrl: "/images/animals/3.png?v=4"  },
  { id:  4, name: "Peacock",     laoName: "ນົກຍູງ",          thaiName: "นกยูง",         emoji: "🦚", numbers: [4,  44, 84], imageUrl: "/images/animals/4.png?v=4"  },
  { id:  5, name: "Lion",        laoName: "ສິງ",              thaiName: "สิงโต",         emoji: "🦁", numbers: [5,  45, 85], imageUrl: "/images/animals/5.png?v=4"  },
  { id:  6, name: "Tiger",       laoName: "ເສືອ",             thaiName: "เสือ",          emoji: "🐯", numbers: [6,  46, 86], imageUrl: "/images/animals/6.png?v=4"  },
  { id:  7, name: "Pig",         laoName: "ໝູ",               thaiName: "หมู",           emoji: "🐷", numbers: [7,  47, 87], imageUrl: "/images/animals/7.png?v=4"  },
  { id:  8, name: "Rabbit",      laoName: "ກະຕ່າຍ",          thaiName: "กระต่าย",      emoji: "🐰", numbers: [8,  48, 88], imageUrl: "/images/animals/8.png?v=4"  },
  { id:  9, name: "Buffalo",     laoName: "ຄວາຍ",             thaiName: "ควาย",          emoji: "🐃", numbers: [9,  49, 89], imageUrl: "/images/animals/9.png?v=4"  },
  { id: 10, name: "Otter",       laoName: "ນາກນໍ້າ",         thaiName: "นาก",           emoji: "🦦", numbers: [10, 50, 90], imageUrl: "/images/animals/10.png?v=4" },
  { id: 11, name: "Dog",         laoName: "ໝາ",               thaiName: "สุนัข",         emoji: "🐕", numbers: [11, 51, 91], imageUrl: "/images/animals/11.png?v=4" },
  { id: 12, name: "Horse",       laoName: "ມ້າ",              thaiName: "ม้า",           emoji: "🐴", numbers: [12, 52, 92], imageUrl: "/images/animals/12.png?v=4" },
  { id: 13, name: "Elephant",    laoName: "ຊ້າງ",             thaiName: "ช้าง",          emoji: "🐘", numbers: [13, 53, 93], imageUrl: "/images/animals/13.png?v=4" },
  { id: 14, name: "House Cat",   laoName: "ແມວບ້ານ",         thaiName: "แมวบ้าน",      emoji: "🐱", numbers: [14, 54, 94], imageUrl: "/images/animals/14.png?v=4" },
  { id: 15, name: "Rat",         laoName: "ໜູ",               thaiName: "หนู",           emoji: "🐭", numbers: [15, 55, 95], imageUrl: "/images/animals/15.png?v=4" },
  { id: 16, name: "Bee",         laoName: "ເຜິ້ງ",            thaiName: "ผึ้ง",          emoji: "🐝", numbers: [16, 56, 96], imageUrl: "/images/animals/16.png?v=4" },
  { id: 17, name: "Heron",       laoName: "ນົກຍາງ",          thaiName: "นกกระยาง",     emoji: "🦤", numbers: [17, 57, 97], imageUrl: "/images/animals/17.png?v=4" },
  { id: 18, name: "Wild Cat",    laoName: "ແມວປ່າ",           thaiName: "แมวป่า",        emoji: "🐈", numbers: [18, 58, 98], imageUrl: "/images/animals/18.png?v=4" },
  { id: 19, name: "Butterfly",   laoName: "ແມງກະເບື້ອ",     thaiName: "ผีเสื้อ",       emoji: "🦋", numbers: [19, 59, 99], imageUrl: "/images/animals/19.png?v=4" },

  // ── Animals 21–40 (two numbers each: id / id+40) ─────────────────────────
  { id: 21, name: "Swallow",     laoName: "ນົກແອ່ນ",         thaiName: "นกนางแอ่น",    emoji: "🐦", numbers: [21, 61], imageUrl: "/images/animals/21.png?v=4" },
  { id: 22, name: "Pigeon",      laoName: "ນົກກາງແກ",        thaiName: "นกพิราบ",       emoji: "🕊️", numbers: [22, 62], imageUrl: "/images/animals/22.png?v=4" },
  { id: 23, name: "Monkey",      laoName: "ລີງ",              thaiName: "ลิง",           emoji: "🐒", numbers: [23, 63], imageUrl: "/images/animals/23.png?v=4" },
  { id: 24, name: "Frog",        laoName: "ກົບ",              thaiName: "กบ",            emoji: "🐸", numbers: [24, 64], imageUrl: "/images/animals/24.png?v=4" },
  { id: 25, name: "Hawk",        laoName: "ແຫຼວ",             thaiName: "เหยี่ยว",       emoji: "🦅", numbers: [25, 65], imageUrl: "/images/animals/25.png?v=4" },
  { id: 26, name: "Naga",        laoName: "ນາກບິນ",           thaiName: "นาค",           emoji: "🐉", numbers: [26, 66], imageUrl: "/images/animals/26.png?v=4" },
  { id: 27, name: "Turtle",      laoName: "ເຕົ່າ",            thaiName: "เต่า",          emoji: "🐢", numbers: [27, 67], imageUrl: "/images/animals/27.png?v=4" },
  { id: 28, name: "Chicken",     laoName: "ໄກ່",              thaiName: "ไก่",           emoji: "🐓", numbers: [28, 68], imageUrl: "/images/animals/28.png?v=4" },
  { id: 29, name: "Eel",         laoName: "ອ່ຽນ",             thaiName: "ปลาไหล",        emoji: "🐍", numbers: [29, 69], imageUrl: "/images/animals/29.png?v=4" },
  { id: 30, name: "Big Fish",    laoName: "ປາໃຫຍ່",          thaiName: "ปลาใหญ่",       emoji: "🐠", numbers: [30, 70], imageUrl: "/images/animals/30.png?v=4" },
  { id: 31, name: "Shrimp",      laoName: "ກຸ້ງ",             thaiName: "กุ้ง",          emoji: "🦐", numbers: [31, 71], imageUrl: "/images/animals/31.png?v=4" },
  { id: 32, name: "Snake",       laoName: "ງູ",               thaiName: "งู",            emoji: "🐍", numbers: [32, 72], imageUrl: "/images/animals/32.png?v=4" },
  { id: 33, name: "Spider",      laoName: "ແມງມຸມ",          thaiName: "แมงมุม",        emoji: "🕷️", numbers: [33, 73], imageUrl: "/images/animals/33.png?v=4" },
  { id: 34, name: "Deer",        laoName: "ກວາງ",             thaiName: "กวาง",          emoji: "🦌", numbers: [34, 74], imageUrl: "/images/animals/34.png?v=4" },
  { id: 35, name: "Goat",        laoName: "ແບ້",              thaiName: "แพะ",           emoji: "🐐", numbers: [35, 75], imageUrl: "/images/animals/35.png?v=4" },
  { id: 36, name: "Honey Badger",laoName: "ເຫງັນ",            thaiName: "อีเห็น",        emoji: "🦡", numbers: [36, 76], imageUrl: "/images/animals/36.png?v=4" },
  { id: 37, name: "Pangolin",    laoName: "ລິ່ນ",             thaiName: "ตัวนิ่ม",       emoji: "🦔", numbers: [37, 77], imageUrl: "/images/animals/37.png?v=4" },
  { id: 38, name: "Porcupine",   laoName: "ເໝັ້ນ",           thaiName: "เม่น",          emoji: "🦔", numbers: [38, 78], imageUrl: "/images/animals/38.png?v=4" },
  { id: 39, name: "Crab",        laoName: "ກະປູ",             thaiName: "ปู",            emoji: "🦀", numbers: [39, 79], imageUrl: "/images/animals/39.png?v=4" },
  { id: 40, name: "Eagle",       laoName: "ນົກອິນຊີ",        thaiName: "อินทรี",        emoji: "🦅", numbers: [40, 80], imageUrl: "/images/animals/40.png?v=4" },
];

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Look up an animal by a last-two-digit value (0–99, where 0 = "00"). */
export function getAnimalByNumber(lastTwo: number): Animal | undefined {
  return animals.find(a => a.numbers.includes(lastTwo));
}

/** Look up an animal by its id (0–40, no id=20). */
export function getAnimalById(id: number): Animal | undefined {
  return animals.find(a => a.id === id);
}
