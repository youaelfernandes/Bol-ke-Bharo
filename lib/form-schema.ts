export type Bi = { hi: string; en: string };

export type Field = {
  id: string;
  label: Bi;
  kind: "text" | "date" | "choice" | "number" | "digits";
  minLen?: number; // for kind "digits"
  maxLen?: number;
  choices?: { value: string; aliases: string[] }[]; // for kind "choice" (uploaded forms)
  risky: boolean; // risky fields are read back for confirmation
  prompt: Bi; // question asked aloud
  meaning: Bi; // plain-language explanation ("iska matlab kya hai?")
  retry: Bi; // said when the answer could not be understood
};

// Bundled sample scholarship form (used when no Gemini key is set)
export const FORM_TITLE = "State Scholarship Application (Sample)";

export const FIELDS: Field[] = [
  {
    id: "name", kind: "text", risky: true,
    label: { hi: "पूरा नाम", en: "Full name" },
    prompt: { hi: "आपका पूरा नाम क्या है?", en: "What is your full name?" },
    meaning: { hi: "आवेदक का नाम, जैसा आधार कार्ड पर लिखा है।", en: "Applicant's name exactly as written on the Aadhaar card." },
    retry: { hi: "नाम समझ नहीं आया। कृपया दोबारा बोलें।", en: "I did not get the name. Please say it again." },
  },
  {
    id: "fatherName", kind: "text", risky: false,
    label: { hi: "पिता का नाम", en: "Father's name" },
    prompt: { hi: "आपके पिता का नाम क्या है?", en: "What is your father's name?" },
    meaning: { hi: "आपके पिता जी का पूरा नाम।", en: "Your father's full name." },
    retry: { hi: "नाम समझ नहीं आया। कृपया दोबारा बोलें।", en: "I did not get the name. Please say it again." },
  },
  {
    id: "dob", kind: "date", risky: true,
    label: { hi: "जन्म तिथि", en: "Date of birth" },
    prompt: { hi: "आपकी जन्म तिथि क्या है? दिन, महीना और साल बोलें।", en: "What is your date of birth? Say day, month and year." },
    meaning: { hi: "आपके जन्म का दिन, महीना और साल।", en: "The day, month and year you were born." },
    retry: { hi: "तारीख समझ नहीं आई। जैसे बोलें: 12 मार्च 2005।", en: "I did not get the date. Say it like: 12 March 2005." },
  },
  {
    id: "category", kind: "choice", risky: false,
    label: { hi: "श्रेणी", en: "Caste category" },
    prompt: { hi: "आपकी श्रेणी क्या है? जनरल, ओबीसी, एससी या एसटी?", en: "What is your category? General, OBC, SC or ST?" },
    meaning: { hi: "आरक्षण की श्रेणी: जनरल, ओबीसी, एससी या एसटी। यह आपके जाति प्रमाण पत्र पर लिखी होती है।", en: "Reservation category: General, OBC, SC or ST. It is written on your caste certificate." },
    retry: { hi: "श्रेणी समझ नहीं आई। जनरल, ओबीसी, एससी या एसटी बोलें।", en: "I did not get it. Say General, OBC, SC or ST." },
  },
  {
    id: "income", kind: "number", risky: false,
    label: { hi: "सालाना पारिवारिक आय (₹)", en: "Annual family income (Rs)" },
    prompt: { hi: "आपके परिवार की सालाना आय कितनी है?", en: "What is your family's annual income?" },
    meaning: { hi: "पूरे परिवार की एक साल की कुल कमाई, रुपयों में।", en: "The total earnings of your whole family in one year, in rupees." },
    retry: { hi: "रकम समझ नहीं आई। जैसे बोलें: दो लाख।", en: "I did not get the amount. Say it like: 2 lakh." },
  },
  {
    id: "domicile", kind: "text", risky: false,
    label: { hi: "निवास राज्य", en: "Domicile state" },
    prompt: { hi: "आप किस राज्य के निवासी हैं?", en: "Which state do you live in?" },
    meaning: { hi: "वह राज्य जहाँ आप स्थायी रूप से रहते हैं।", en: "The state where you permanently live." },
    retry: { hi: "राज्य समझ नहीं आया। कृपया दोबारा बोलें।", en: "I did not get the state. Please say it again." },
  },
  {
    id: "aadhaar", kind: "digits", minLen: 12, maxLen: 12, risky: true,
    label: { hi: "आधार नंबर", en: "Aadhaar number" },
    prompt: { hi: "आपका आधार नंबर क्या है? एक एक अंक बोलें।", en: "What is your Aadhaar number? Say it digit by digit." },
    meaning: { hi: "आपके आधार कार्ड का 12 अंकों का नंबर।", en: "The 12-digit number on your Aadhaar card." },
    retry: { hi: "12 अंक पूरे नहीं मिले। एक एक अंक बोलें।", en: "I did not get all 12 digits. Say them one by one." },
  },
  {
    id: "mobile", kind: "digits", minLen: 10, maxLen: 10, risky: false,
    label: { hi: "मोबाइल नंबर", en: "Mobile number" },
    prompt: { hi: "आपका मोबाइल नंबर क्या है?", en: "What is your mobile number?" },
    meaning: { hi: "आपका 10 अंकों का फ़ोन नंबर।", en: "Your 10-digit phone number." },
    retry: { hi: "10 अंक पूरे नहीं मिले। एक एक अंक बोलें।", en: "I did not get all 10 digits. Say them one by one." },
  },
  {
    id: "bank", kind: "digits", minLen: 9, maxLen: 18, risky: true,
    label: { hi: "बैंक खाता नंबर", en: "Bank account number" },
    prompt: { hi: "आपका बैंक खाता नंबर क्या है? एक एक अंक बोलें।", en: "What is your bank account number? Say it digit by digit." },
    meaning: { hi: "आपके बैंक खाते का नंबर, जिसमें छात्रवृत्ति का पैसा आएगा।", en: "Your bank account number, where the scholarship money will be sent." },
    retry: { hi: "खाता नंबर पूरा नहीं मिला। एक एक अंक बोलें।", en: "I did not get the full account number. Say it digit by digit." },
  },
];

export const DONE_MSG: Bi = {
  hi: "फॉर्म भर गया। कृपया स्क्रीन पर एक बार जाँच लें।",
  en: "The form is filled. Please check it once on the screen.",
};
export const GREET_MSG: Bi = {
  hi: "नमस्ते! मैं आपका फॉर्म भरने में मदद करूँगा। बस बोलते जाइए।",
  en: "Hello! I will help you fill this form. Just speak.",
};
export const FIXING_MSG: Bi = { hi: "ठीक है, उसे सुधारते हैं।", en: "Okay, let us fix that." };
