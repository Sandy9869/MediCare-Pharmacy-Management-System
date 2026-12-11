const bcrypt = require('bcryptjs');
const db = require('./db');

const cats = [
  'Pain Relief',
  'Cold and Cough',
  'Vitamins',
  'Digestive Health',
  'Diabetes Care',
  'Skin Care',
  'First Aid'
];
const insCat = db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)');
cats.forEach(c => insCat.run(c));

// Reset medicines and dependent tables for reproducible seeding
try {
  db.prepare('DELETE FROM order_items').run();
  db.prepare('DELETE FROM orders').run();
  db.prepare('DELETE FROM prescriptions').run();
  db.prepare('DELETE FROM medicines').run();
  db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('medicines', 'orders', 'order_items', 'prescriptions')").run();
} catch (e) {
  console.warn('Warning during cleanup:', e.message);
}

const catId = n => db.prepare('SELECT id FROM categories WHERE name = ?').get(n).id;
const ins = db.prepare(`INSERT INTO medicines
  (name, generic_name, manufacturer, category_id, price, dosage_form, description, requires_prescription, stock, image_url, keywords)
  VALUES (?,?,?,?,?,?,?,?,?,?,?)`);

const placeholder = '/images/medicine-placeholder.svg';

const data = [
  // 1-6 Initial catalog with symptom keywords
  ['Crocin 500', 'Paracetamol', 'GSK', 'Pain Relief', 30, 'Tablet', 'Effective relief from fever and mild to moderate pain.', 0, 120, placeholder, 'fever, headache, body pain, temperature, mild ache'],
  ['Brufen 400', 'Ibuprofen', 'Abbott', 'Pain Relief', 42, 'Tablet', 'Reduces pain, stiffness, and inflammation caused by aches or arthritis.', 0, 80, placeholder, 'pain, arthritis, joint swelling, inflammation, muscle ache, back pain'],
  ['Benadryl Syrup', 'Diphenhydramine', 'J&J', 'Cold and Cough', 95, 'Syrup', 'Reliable relief from cough, throat irritation, and sneezing.', 0, 45, placeholder, 'cough, throat irritation, dry cough, sneezing, allergy, cold'],
  ['Revital H', 'Multivitamin', 'Sun Pharma', 'Vitamins', 310, 'Capsule', 'Daily multivitamin enriched with ginseng to boost stamina and immunity.', 0, 60, placeholder, 'weakness, fatigue, immunity, daily energy, vitamin deficiency, stamina'],
  ['Digene Gel', 'Antacid', 'Abbott', 'Digestive Health', 110, 'Gel', 'Fast action against acidity, heartburn, and gas discomfort.', 0, 0, placeholder, 'acidity, heartburn, gas, indigestion, acid reflux, stomach bloating'],
  ['Glycomet 500', 'Metformin', 'USV', 'Diabetes Care', 28, 'Tablet', 'First-line medication for type-2 diabetes to manage blood glucose levels.', 1, 200, placeholder, 'diabetes, blood sugar, glucose, high sugar, insulin, type 2'],

  // 7-20 Expanded catalog
  ['Dolo 650', 'Paracetamol', 'Micro Labs', 'Pain Relief', 32, 'Tablet', 'Fast-acting paracetamol for high fever, cold body pain, and headache.', 0, 150, placeholder, 'fever, severe headache, viral fever, body ache, chills, temperature'],
  ['Combiflam', 'Ibuprofen + Paracetamol', 'Sanofi', 'Pain Relief', 48, 'Tablet', 'Dual formula tackling acute joint, tooth, and muscle inflammation.', 0, 90, placeholder, 'toothache, acute pain, muscular strain, joint stiffness, sprain'],
  ['Ascoril D Plus', 'Dextromethorphan', 'Glenmark', 'Cold and Cough', 118, 'Syrup', 'Sugar-free syrup targeting allergic dry cough and scratchy throat.', 0, 65, placeholder, 'dry cough, chest congestion, throat scratch, coughing, allergic cold'],
  ['Otrivin Nasal Spray', 'Xylometazoline', 'GSK', 'Cold and Cough', 92, 'Spray', 'Clears blocked nasal passages quickly within 25 seconds.', 0, 40, placeholder, 'blocked nose, nasal congestion, runny nose, sinus pressure, breathing'],
  ['Becosules Z', 'Vitamin B-Complex + Zinc', 'Pfizer', 'Vitamins', 52, 'Capsule', 'Restores vital B vitamins and strengthens skin tissue against mouth ulcers.', 0, 110, placeholder, 'mouth ulcer, tongue sores, b-complex, vitamin deficiency, skin glow'],
  ['Shelcal 500', 'Calcium + Vitamin D3', 'Torrent', 'Vitamins', 135, 'Tablet', 'Promotes bone density and calcium absorption in adults.', 0, 75, placeholder, 'calcium, weak bones, osteoporosis, vitamin d, joint health, fractures'],
  ['Gelusil MPS', 'Antacid', 'Pfizer', 'Digestive Health', 25, 'Tablet', 'Chewable mint antacid providing prompt relief from indigestion and acid gas.', 0, 140, placeholder, 'chewable antacid, gas, burning chest, burping, sour stomach, acidity'],
  ['Pan 40', 'Pantoprazole', 'Alkem', 'Digestive Health', 155, 'Tablet', 'Proton pump inhibitor healing gastric ulcers and gastroesophageal reflux.', 1, 85, placeholder, 'stomach ulcer, GERD, severe acidity, morning reflux, gastric acidity'],
  ['Janumet 50/500', 'Sitagliptin + Metformin', 'MSD', 'Diabetes Care', 320, 'Tablet', 'Advanced combo therapy controlling persistent high blood sugar.', 1, 50, placeholder, 'diabetes type 2, fasting sugar, HbA1c, high glucose, insulin control'],
  ['Betadine 10% Ointment', 'Povidone Iodine', 'Win-Medicare', 'First Aid', 125, 'Ointment', 'Broad-spectrum microbicidal antiseptic treating cuts, minor burns, and scrapes.', 0, 95, placeholder, 'cut, wound, scrape, burn, antiseptic, skin infection, injury, first aid'],
  ['Hansaplast Bandage Pack', 'Adhesive Strip', 'Beiersdorf', 'First Aid', 45, 'Pack', 'Flexible breathable medicated strips protecting everyday scrapes.', 0, 180, placeholder, 'bandage, cut, finger scrape, bleeding, wound dressing, adhesive strip'],
  ['Dettol Antiseptic Liquid', 'Chloroxylenol', 'Reckitt', 'First Aid', 85, 'Liquid', 'Proven antiseptic liquid guarding against skin infections from cuts.', 0, 120, placeholder, 'disinfectant, antiseptic bath, wound cleaning, germ protection, hygiene'],
  ['Boroline Antiseptic Cream', 'Boric Acid + Zinc Oxide', 'GD Pharma', 'Skin Care', 40, 'Cream', 'Heritage protective cream smoothing chapped lips and dry rough skin.', 0, 100, placeholder, 'dry skin, cracked heels, chapped lips, winter dryness, rough elbows'],
  ['Sebamed Cleansing Foam', 'Montaline C40', 'Sebapharma', 'Skin Care', 580, 'Foam', 'Dermatologist tested pH 5.5 cleansing foam combating acne and blackheads.', 0, 30, placeholder, 'acne, pimples, oily face, blackheads, skin breakout, face wash']
];

data.forEach(d => ins.run(d[0], d[1], d[2], catId(d[3]), d[4], d[5], d[6], d[7], d[8], d[9], d[10]));
console.log(`Seeded ${data.length} medicines across ${cats.length} categories with symptom keywords.`);

// Seed Users (Admin & Sample Customer)
const adminHash = bcrypt.hashSync('Admin@123', 10);
const custHash = bcrypt.hashSync('Customer@123', 10);

const upsertUser = db.prepare(`
  INSERT INTO users (name, email, password_hash, role)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(email) DO UPDATE SET
    name = excluded.name,
    password_hash = excluded.password_hash,
    role = excluded.role
`);

upsertUser.run('System Administrator', 'admin@medicare.com', adminHash, 'admin');
upsertUser.run('Demo Customer', 'customer@medicare.com', custHash, 'customer');

console.log('Seeded Users:');
console.log(' - Admin: admin@medicare.com / Admin@123');
console.log(' - Customer: customer@medicare.com / Customer@123');
console.log('\n[SECURITY NOTE] Default Admin seeded: admin@medicare.com / Admin@123 - Please change this password in production!');
