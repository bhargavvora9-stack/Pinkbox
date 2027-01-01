// Illustrative copy supplied in PinkBox_All_Products_India_Reviews.xlsx.
// These entries are not order-verified customer testimonials. Keep them visibly
// labelled as samples, never include them in rating totals or Product review schema,
// and reduce the sample count as verified customer reviews are approved.
const SAMPLE_PRODUCT_FEEDBACK = {
  "7 Soft Diaper Jumbo Pack - XL (24 Pcs)": [
    { title: "No leaks during active play", text: "360-degree leak guards keep clothes dry." },
  ],
  "7 Soft Diaper Premium Pack - S (75 Pcs)": [
    { title: "Gentle elastic, no waist marks", text: "360-degree soft waistband stretches smoothly as baby moves." },
  ],
  "7 Soft Diaper Maha Jumbo Pack - M (72 Pcs)": [
    { title: "Economical monthly pack for M size", text: "70+ diapers in one pack is super convenient for daily use." },
    { title: "Rash-free & super breathable", text: "Antibacterial layer and airy sheet protect sensitive baby skin." },
  ],
  "24 Care Active Anions - XXL (8 Pcs)": [
    { title: "Very reliable for heavy flow days", text: "Absorbs quickly without feeling wet on top. Wings stick properly and stay in place all day." },
  ],
  "7 Soft Maxi Care Cottony - XL (6 Pcs)": [
    { title: "Reliable everyday protection", text: "Absorbs well and controls odour nicely. Will order the bigger pack next time." },
    { title: "Value for money trial pack", text: "Affordable, clean packaging, and dependable performance." },
    { title: "Great quality at a small pack price", text: "Bought this small pack to test the brand first—super soft and zero rashes!" },
  ],
  "Extra Sure 3X - XXL (40 Pcs)": [
    { title: "Pocket-friendly monthly essential", text: "Best budget-friendly XXL pad pack online. Delivery was super quick." },
    { title: "Strong wings, stays in place", text: "Doesn't twist or fold while sleeping. Soft enough for all-night wear." },
  ],
  "7 Soft Diaper Maha Jumbo Pack - L (62 Pcs)": [
    { title: "Best bulk value for L-size diapers!", text: "Big pack lasts weeks and saves money on every diaper." },
    { title: "Comfortable for active movement", text: "Doesn't restrict walking, jumping, or sleeping." },
  ],
  "7 Soft Diaper Maha Jumbo Pack - XL (56 Pcs)": [
    { title: "Super soft & rash-free", text: "Breathable cottony layer keeps skin dry and irritation-free." },
    { title: "Smart wetness indicator", text: "Clear colour change lets you know right on time." },
    { title: "Great for travel & night use", text: "Dependable protection for long hours." },
    { title: "Worth stocking up", text: "Excellent value and fast delivery across India." },
    { title: "Best 56-piece family pack for XL size!", text: "Hard to find good XL jumbo packs at this reasonable price—huge savings." },
  ],
  "7 Soft Diaper Jumbo Pack - S (40 Pcs)": [
    { title: "Zero diaper rashes", text: "Breathable layer keeps skin airy and rash-free even in warm weather." },
    { title: "Wetness indicator is so helpful", text: "Colour-changing line makes it super easy to know when to change." },
  ],
  "7 Soft Ultra Care - XL (6 Pcs)": [
    { title: "Great for active routines", text: "Comfortable during long commutes and workouts." },
    { title: "Extra-long wings stay put", text: "Doesn't move around during busy days." },
    { title: "Leak guards work great", text: "Even though it's ultra-thin, there's zero side leakage." },
  ],
  "7 Soft Maxi Care Cottony - XL (18 Pcs, Blue Pack)": [
    { title: "Good grip and fit", text: "Conforms well to body movement during busy days." },
    { title: "Quick absorption & dry feel", text: "Deep channels pull moisture in fast and keep you feeling dry for hours." },
  ],
  "7 Soft Diaper Jumbo Pack - M (34 Pcs)": [
    { title: "Breathable material for Indian weather", text: "Doesn't trap heat, keeping diaper rashes away." },
  ],
  "7 Soft Maxi Care - L (6 Pcs)": [
    { title: "Worth keeping handy", text: "Great backup pack to keep in your bag." },
  ],
};

export function getSampleProductFeedback(productTitle, verifiedReviewCount = 0) {
  const samples = SAMPLE_PRODUCT_FEEDBACK[String(productTitle || "").trim()] || [];
  const safeCount = Math.max(0, Math.floor(Number(verifiedReviewCount) || 0));
  return samples.slice(Math.min(safeCount, samples.length));
}
