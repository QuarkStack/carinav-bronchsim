# Notices and credits

Carinav is an education prototype for practising airway navigation. It is not a medical device, not a validated
assessment tool, and not clinical advice. It is provided as is, to the extent Australian law (including the
Australian Consumer Law) allows.

## Third-party software

- **three.js** r187 (`vendor/`), copyright 2010-2026 three.js authors, MIT licence (`vendor/three-LICENSE.txt`),
  unmodified build files.
- **Poppins** (`vendor/fonts/poppins-*.woff2`), copyright 2020 The Poppins Project Authors, and **Montserrat Alternates**
  (`vendor/fonts/montserrat-alternates-500.woff2`), copyright 2011 The Montserrat Project Authors, both under the SIL Open Font
  License 1.1 (the licence files lie beside them). Changed: cut down to the letters of the logo.

## Sounds

- The recordings of coughs in `audio/` come from a third party, under terms that allow them as part of this simulator but not by
  themselves. Neither of this repository's licences covers them: do not take them out to use or pass on.
- The recordings of stridor in the same file were made for this simulator by its author. Neither licence covers them either: they are here
  only as part of the simulator.
- The recordings of laboured breathing in the same file were made for this simulator by its author as well, and are here on the same footing.
- The monitor, the suction, the froth in it and the room are made by the program (`src/audio/machines.js`), with no recordings. Sources for the monitor's tone:
  Loeb RG, Brecknell B, Sanderson PM. The sounds of desaturation: a survey of commercial pulse oximeter sonifications. Anesth Analg. 2016;122(5):1395-1403.
  Brown Z, Edworthy J, Sneyd R. A comparison of linear and logarithmic auditory tones in pulse oximeters. <https://core.ac.uk/download/74388635.doc>

## Pictures

- `pictures/face.webp` and `pictures/prongs.webp` were made with an image generator and show no real person. The other files in
  `pictures/` (the depth of the face, the gauze, the hands and the mask) were drawn for this simulator.

## Third-party data under a licence

- **Montesantos S, Katz I, Pichelin M, Caillibotte G.** The creation and statistical evaluation of a deterministic
  model of the human bronchial tree from HRCT images. PLoS ONE 2016;11(12):e0168026.
  <https://doi.org/10.1371/journal.pone.0168026>. Supporting information S1 (airway data of six healthy adults) is
  licensed under CC BY 4.0 (<https://creativecommons.org/licenses/by/4.0/>). Changes: the branch directions,
  lengths and trunk calibres in `data/anatomy/airway-tree.v0.3.json` were summarised from it (means across the six
  subjects) and combined with the other sources below. The original authors do not endorse this project.

## Published sources for the airway table

Values taken from these papers are cited in the table itself (`sources`, and each value's `refs`). Only facts and
measurements are used; no text, figures or tables are reproduced.

- Mi W, Zhang C, Wang H, et al. Measurement and analysis of the tracheobronchial tree in Chinese population using computed tomography. PLoS One. 2015;10(4):e0123177. <https://pmc.ncbi.nlm.nih.gov/articles/PMC4404098>
- Ulusoy M, Uysal II, Kivrak AS, et al. Age and gender related changes in bronchial tree: a morphometric study with multidetector CT. Eur Rev Med Pharmacol Sci. 2016;20:3351-3357. <https://www.europeanreview.org/wp/wp-content/uploads/3351-3357-Age-and-gender-related-changes-in-bronchial-tree-a-morphometric-study-with-multidedector-CT.pdf>
- Coskun ZK, Atalar K, Akar B. Systematic literature study of trachea and bronchus morphology in children and adults. Folia Morphol. 2023;82(3):457-466. <https://journals.viamedica.pl/folia_morphologica/article/download/FM.a2022.0073/68418>
- Montaudon M, Desbarats P, Berger P, et al. Assessment of bronchial wall thickness and lumen diameter in human adults using multi-detector computed tomography: comparison with theoretical models. J Anat. 2007;211(5):579-588. <https://pmc.ncbi.nlm.nih.gov/articles/PMC2375785>
- Sauret V, Halson PM, Brown IW, Fleming JS, Bailey AG. Study of the three-dimensional geometry of the central conducting airways in man using computed tomographic (CT) images. J Anat. 2002;200(2):123-134. <https://pmc.ncbi.nlm.nih.gov/articles/PMC1570625>
- Montesantos S, Katz I, Pichelin M, Caillibotte G. The creation and statistical evaluation of a deterministic model of the human bronchial tree from HRCT images. PLoS One. 2016;11(12):e0168026. <https://pmc.ncbi.nlm.nih.gov/articles/PMC5157997>
- Nagashima T, Shimizu K, Ohtaki Y, et al. An analysis of variations in the bronchovascular pattern of the right upper lobe using three-dimensional CT angiography and bronchography. Gen Thorac Cardiovasc Surg. 2015;63(6):354-360. <https://pmc.ncbi.nlm.nih.gov/articles/PMC4454828>
- Nagashima T, Shimizu K, Ohtaki Y, et al. Analysis of variation in bronchovascular pattern of the right middle and lower lobes of the lung using three-dimensional CT angiography and bronchography. Gen Thorac Cardiovasc Surg. 2017;65(6):343-349. <https://pmc.ncbi.nlm.nih.gov/articles/PMC5437148>
- He H, Wang F, Wang PY, et al. Anatomical analysis of variations in the bronchus pattern of the left upper lobe using three-dimensional computed tomography angiography and bronchography. Ann Transl Med. 2022;10(6):305. <https://pmc.ncbi.nlm.nih.gov/articles/PMC9011284>
- Javed S, Mei Y, Zhang Y, et al. Multi-slice computed tomographic analysis and identification of remarkable anatomical types of segmental bronchi in bilateral inferior lobes: based on extensive data. Quant Imaging Med Surg. 2023;13(12):7777-7788. <https://qims.amegroups.org/article/view/118424/html>
- Akdeniz A, Kara E. Determining tracheobronchial tree with anatomical dissection: 204 cases. Turk Thorac J. 2021;22(2):124-129. <https://pmc.ncbi.nlm.nih.gov/articles/PMC8051302>
- Shaik Z, Ramulu VM, Hanimann KS. A study on anatomical dimensions of bronchial tree. Int J Res Med Sci. 2016;4(7):2761-2765. <https://www.msjonline.org/index.php/ijrms/article/download/1002/966/3937>
- Life in the Fast Lane (LITFL). Bronchoscopic anatomy. <https://litfl.com/bronchoscopic-anatomy/>
- Segmental names follow Jackson CL, Huber JF. Dis Chest 1943;9:319-326 and Boyden EA. Segmental Anatomy of the Lungs (1955); subsegmental a/b/c letters follow the Japanese (Yamashita 1978) system as used in He 2022 and Nagashima 2015/2017.
- Zhou D, Gao Y, Wang H, et al. Prevalence and anatomical characteristics of subsuperior segment in lung lower lobe. J Thorac Cardiovasc Surg. 2023;165(3):864-872. <https://doi.org/10.1016/j.jtcvs.2022.04.006>
- Ghaye B, Szapiro D, Fanchamps JM, Dondelinger RF. Congenital bronchial abnormalities revisited. RadioGraphics. 2001;21(1):105-119. <https://doi.org/10.1148/radiographics.21.1.g01ja06105>
- Haskin PH, Goodman LR. Normal tracheal bifurcation angle: a reassessment. AJR Am J Roentgenol. 1982;139(5):879-882. <https://doi.org/10.2214/ajr.139.5.879>
- Sheel AW, Guenette JA, Yuan R, Holy L, Mayo JR, McWilliams AM, Lam S, Coxson HO. Evidence for dysanapsis using computed tomographic imaging of the airways in older ex-smokers. J Appl Physiol. 2009;107(5):1622-1628. <https://pmc.ncbi.nlm.nih.gov/articles/PMC2777797>
- Diaz AA, Rahaghi FN, Ross JC, et al. Understanding the contribution of native tracheobronchial structure to lung function: CT assessment of airway morphology in never smokers. Respir Res. 2015;16:23. <https://pmc.ncbi.nlm.nih.gov/articles/PMC4335784>
- Ichinose J, Matsuura Y, Nakao M, Mun M. Bilateral lung cancer resection with preservation of an accessory cardiac lobe. BMJ Case Rep. 2020;13(11):e239604. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7607584>

## Published sources for the upper airway learning points

What to look for from the mouth to just below the cords, how to steer and use lignocaine there, and when to refer to ENT (`data/learning-points.json`, `upper`), in this sim's own words:

- Optimal care pathway for people with head and neck cancers, 2nd edition (2021), quick reference guide. <https://cancer.org.au/assets/pdf/head-and-neck-cancers-quick-reference-guide>
- State referral criteria for adult ENT clinics: voice disorders (<https://www.health.nsw.gov.au/outpatients/referrals/Pages/voice-disorders-adult.aspx>), hoarse voice (<https://health.vic.gov.au/statewide-referral-criteria/hoarse-voice-dysphonia>) and dysphagia (<https://health.vic.gov.au/statewide-referral-criteria/dysphagia-ent>)
- Clinical practice guideline: hoarseness (dysphonia) (update). Otolaryngol Head Neck Surg. 2018. <https://doi.org/10.1177/0194599817751030>
- Kim DH, Kang BH, Um SJ, Kim I. Diagnostic value of bronchoscopy in detecting laryngopharyngeal disorders: clinical utility and limitations. Medicina. 2025;61(9):1617. <https://doi.org/10.3390/medicina61091617>
- Wong EYH, Berkowitz RG. Acute epiglottitis in adults (17 seen at one Australian hospital). ANZ J Surg. 2001;71:740-743.
- Dankbaar JW, Pameijer FA. Vocal cord paralysis: anatomy, imaging and pathology. Insights Imaging. 2014. <https://doi.org/10.1007/s13244-014-0364-y>
- Chen M, Li C, Yang Y, Cheng L, Wu H. A morphological classification for vocal fold leukoplakia. <https://doi.org/10.1016/j.bjorl.2018.04.014>
- Yao A, Bates TJ, Pearson J, et al. Laryngeal candidiasis: our experience from sixty biopsy specimens. Clin Otolaryngol. 2018;43:729-732. <https://doi.org/10.1111/coa.13034>
- Leong P, Gibson PG, Vertigan AE, Hew M, McDonald VM, Bardin PG. Vocal cord dysfunction/inducible laryngeal obstruction: 2022 roundtable report. Respirology. 2023;28:615-626. <https://doi.org/10.1111/resp.14518>
- Leong P, Lee J, Avram A, Vertigan AE, Bardin PG. Inducible laryngeal obstruction: a deceptive mimic of asthma, anaphylaxis and other airway disorders. Respiratory Medicine Today. 2026;11(1):13-19.
- Review of vocal cord dysfunction (laryngoscopy without sedation is the diagnostic standard). <https://pmc.ncbi.nlm.nih.gov/articles/PMC2603516/>
- Nunn AC, Nouraei SAR, George PJ, Sandhu GS, Nouraei SAR. Not always asthma: clinical and legal consequences of delayed diagnosis of laryngotracheal stenosis. Case Rep Otolaryngol. 2014:325048. <https://doi.org/10.1155/2014/325048>
- Simon SR, Florie M, Pilz W, et al. Association between pharyngeal pooling and aspiration using fiberoptic endoscopic evaluation of swallowing in head and neck cancer patients with dysphagia. Dysphagia. 2020;35:42-51. <https://doi.org/10.1007/s00455-019-09992-x>
- National Cancer Institute. Hypopharyngeal cancer treatment (PDQ), health professional version. <https://www.cancer.gov/types/head-and-neck/hp/adult/hypopharyngeal-treatment-pdq>
- Regional and topical anaesthesia of upper airways (review): which nerve feels what, how fast lignocaine works, the piriform fossa method. <https://pmc.ncbi.nlm.nih.gov/articles/PMC2900072/>
- The sensory gatekeeper of the larynx: anatomy and clinical importance of the internal branch of the superior laryngeal nerve. Diagnostics. 2025;15(13):1711. <https://www.mdpi.com/2075-4418/15/13/1711>
- 1% against 2% lignocaine, sprayed as you go (randomised trial). Egypt J Bronchol. 2025;19:12. <https://doi.org/10.1186/s43168-025-00370-w>
- Bhaskar SB. Flexible fibreoptic bronchoscopy. Karnataka Anaesth J. 2020;18(3-4):51-60 (a large epiglottis, jaw thrust, tongue forward). <https://karnatakaanesthesiajournal.in/index.php/kaj/article/download/170184/116615/417694>
- Association of Anaesthetists. Quick Reference Handbook, 3-10 Local anaesthetic toxicity, version 2, 2023. <https://anaesthetists.org/Portals/0/PDFs/QRH/QRH_3-10_Local_anaesthetic_toxicity_v2_June%202023.pdf>
- The British Thoracic Society and Difficult Airway Society guidelines below.

While the cords are locked shut, or a relaxed throat has fallen back (`spasm` and `fallen`), and for how those are simulated:

- Association of Anaesthetists. Quick Reference Handbook, 3-6 Laryngospasm and stridor, version 1 (steps and doses). <https://www.rightdecisions.scot.nhs.uk/sjh-theatres-and-anaesthetics/anaesthetic-emergencies/3-6-laryngospasm-and-stridor>
- Visvanathan T, Kluger M, Webb R, Westhorpe R. Crisis management during anaesthesia: laryngospasm. Qual Saf Health Care. 2005;14(3):e3 (189 Australian reports: causes, how it shows, pulmonary oedema). <https://pmc.ncbi.nlm.nih.gov/articles/PMC1744026>
- Life in the Fast Lane. Laryngospasm (educational review: Larson's point, course). <https://litfl.com/laryngospasm/>
- Larson CP Jr. Laryngospasm: the best treatment. Anesthesiology. 1998;89(5):1293-1294. <https://pubmed.ncbi.nlm.nih.gov/9822036/>
- Life in the Fast Lane. Preoxygenation (oxygen in the lungs, how fast it is used, how soon the saturation falls). <https://litfl.com/preoxygenation/>
- Sirian R, et al. Physiology of apnoea and the benefits of preoxygenation. Contin Educ Anaesth Crit Care Pain. 2009 (how fast the saturation falls). <https://anaesthetics.ukzn.ac.za/Libraries/ab2/Physiology_of_apnoea_preoxygenation_CEACCP_2009.pdf>
- Biffen A, Hughes R. Apnoea and pre-oxygenation. Update in Anaesthesia (volume 29) (gas in the lungs at rest). <https://resources.wfsahq.org/wp-content/uploads/uia29-Apnoea-and-pre-oxygenation.pdf>
- Laviola M, et al. Effect of oxygen fraction on airway rescue: a computational modelling study. Br J Anaesth. 2020 (what induction takes from it). <https://pmc.ncbi.nlm.nih.gov/articles/PMC7339872>
- Choi, et al. Comparison of desaturation and resaturation response times between transmission and reflectance pulse oximeters. Acta Anaesthesiol Scand. 2010 (the finger's times down and back with 100% oxygen). <https://www.pubmed.gov/19719816/>
- In-Ear SpO2: A Tool for Wearable, Unobtrusive Monitoring of Core Blood Oxygen Saturation. Sensors. 2020;20(17):4879 (how late the finger is after holding the breath). <https://pmc.ncbi.nlm.nih.gov/articles/PMC7506719>
- Inter-Finger Variability of SpO2 During Hypoxemia and Step Resaturation. Healthcare. 2025;13(20):2648 (the way back on plain air). <https://www.mdpi.com/2227-9032/13/20/2648>
- Pertzov B, et al. Significant delay in the detection of desaturation between finger transmittance and earlobe reflectance oximetry probes during fiberoptic bronchoscopy: analysis of 104 cases. Lung. 2019;197(1):67-72 (how late the finger probe is). <https://link.springer.com/article/10.1007/s00408-018-0180-0>
- Severinghaus JW. Simple, accurate equations for human blood O2 dissociation computations. J Appl Physiol. 1979;46(3):599-602.
- Pirozynski M, Sliwinski P, Zielinski J. Effect of different volume of BAL fluid on arterial oxygen saturation. Eur Respir J. 1988;1(10):943-947 (how far the saturation falls with 100 and 200 mL, and how long it takes to come back).
- Gibson PG, Breit SN, Bryant DH. Hypoxia during bronchoalveolar lavage. Aust N Z J Med. 1990;20(1):39-43 (the fall is largest when bronchoscopy includes a lavage).
- Performing bronchoalveolar lavage as per the American Thoracic Society guidelines 2012: an analysis of 100 consecutive cases. J Pak Med Assoc. 2013;63(11):1363-1367 (the mean saturation during a lavage on air and on 5 L/min by nasal prongs, and the time back to baseline). <https://archive.jpma.org.pk/article-details/5156>
- Bohringer C. Distraction of the anesthesiologist and lack of resuscitation drugs resulting in delayed treatment of laryngospasm. PSNet, Agency for Healthcare Research and Quality. 2023 (positive pressure should not be the main treatment). <https://psnet.ahrq.gov/web-mm/distraction-anesthesiologist-and-lack-resuscitation-drugs-resulting-delayed-treatment>
- Stahl DL, Richard KM, Papadimos TJ. Complications of bronchoscopy: a concise synopsis. Int J Crit Illn Inj Sci. 2015;5(3):189-195 (how often). <https://pmc.ncbi.nlm.nih.gov/articles/PMC4613418/>
- Kuna ST, Woodson LC, Solanki DR, Esch O, Frantz DE, Mathru M. Effect of progressive mandibular advancement on pharyngeal airway size in anesthetized adults. Anesthesiology. 2008;109(4):605-612 (how far the throat falls back, and what moving the jaw gives back). <https://pmc.ncbi.nlm.nih.gov/articles/PMC2614140>
- Vonk PE, Uniken Venema JAM, Hoekema A, et al. Jaw thrust versus the use of a boil-and-bite mandibular advancement device as a screening tool during drug-induced sleep endoscopy. J Clin Sleep Med. 2020;16(7):1021-1027. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7954074>
- Australian and New Zealand College of Anaesthetists. PG09(G) Guideline on procedural sedation. 2023 (capnography, loss of tone in the throat).

## Published sources for the lavage drill
- Meyer KC, Raghu G, Baughman RP, et al. An official American Thoracic Society clinical practice guideline: the clinical utility of bronchoalveolar lavage cellular analysis in interstitial lung disease. Am J Respir Crit Care Med. 2012;185(9):1004-1014 (site, volumes, suction, return, and what the cells point to). <https://doi.org/10.1164/rccm.201202-0320ST>
- British Thoracic Society guideline for diagnostic flexible bronchoscopy in adults (oxygen, lavage volumes).
- MSD Manual, Professional edition. Diffuse alveolar haemorrhage and pulmonary-renal syndrome (samples that get bloodier, and the tests for the cause). <https://www.msdmanuals.com/en-pt/professional/pulmonary-disorders/diffuse-alveolar-hemorrhage-and-pulmonary-renal-syndrome/diffuse-alveolar-hemorrhage>
- Review of diffuse alveolar haemorrhage, 2019 (haemosiderin-laden macrophages). <https://pmc.ncbi.nlm.nih.gov/articles/PMC7247111>
- EORTC/MSGERC consensus definitions of invasive fungal disease, 2020 (galactomannan). <https://pmc.ncbi.nlm.nih.gov/articles/PMC7486838>
- Quantitative Pneumocystis PCR in lavage fluid, 2020. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7451042>
- Cytomegalovirus definitions for trials in transplant recipients, 2024 update (viral load in lavage fluid). <https://pmc.ncbi.nlm.nih.gov/articles/PMC11426271>

## Published sources for the bleeding drill
- Tranexamic acid versus adrenaline for controlling iatrogenic bleeding during flexible bronchoscopy, a multicentre randomised double-blind trial. Chest. 2023 (PMID 36273651: cold saline first, then 100 mg or 0.2 mg, up to three doses; alike in how often it stopped).
- British Thoracic Society guideline for diagnostic flexible bronchoscopy in adults, 2013, appendix 6 (bleeding: cold saline, adrenaline, wedging, a balloon). <https://www.brit-thoracic.org.uk/document-library/guidelines/bronchoscopy/appendix-6-management-approach-to-bleeding-at-bronchoscopy>
- Society for Advanced Bronchoscopy, bleeding tool kit, 2024 (tranexamic acid 100 mg in 2 mL; adrenaline 1:10,000 in 1 mL aliquots, never more than 200 mcg at a time). Named and quoted in a physician's written summary of the guidelines given to this project on 27/12/2026; the document itself was not read here.
- Iatrogenic bleeding during flexible bronchoscopy: risk factors, prophylactic measures and management. ERJ Open Res. 2017;3(2):00084-2016 (wedging without suction, the arrhythmias adrenaline can cause). <https://pmc.ncbi.nlm.nih.gov/articles/PMC5478796>
- Folch EE, et al. Standardized definitions of bleeding after transbronchial lung biopsy: a Delphi consensus statement from the Nashville Working Group. Chest. 2020. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7403751>
- Ventricular fibrillation after adrenaline given down the bronchoscope, 2024. <https://pmc.ncbi.nlm.nih.gov/articles/PMC11390090>

## Published sources for lignocaine and cough

- Du Rand IA, Blaikley J, Booton R, et al. British Thoracic Society guideline for diagnostic flexible bronchoscopy in adults. Thorax. 2013;68 Suppl 1:i1-i44, and its appendix 8 (doses, onset, symptoms of toxicity). <https://thorax.bmj.com/content/68/Suppl_1/i1.long>
- Survey of 105 respiratory physicians in the UK: strengths of lignocaine used at bronchoscopy. Eur Respir J. 2013;42 Suppl 57:P3775. <https://publications.ersnet.org/content/erj/42/suppl57/p3775>
- Lignocaine 4% topical solution, Australian product information (40 mg/mL, 1 to 5 mL). <https://www.nps.org.au/assets/medicines/7394be73-9c57-418a-9d58-a53300fed4f1.pdf>
- Ahmad I, El-Boghdadly K, Bhagrath R, et al. Difficult Airway Society guidelines for awake tracheal intubation (ATI) in adults. Anaesthesia. 2020;75:509-528 (9 mg/kg of lean body weight). <https://pubmed.ncbi.nlm.nih.gov/31729018/>

How far the airways move with the breath and the heartbeat:

- Jan N, Hugo GD, Mukhopadhyay N, Weiss E. Respiratory motion variability of primary tumors and lymph nodes during radiotherapy of locally advanced non-small-cell lung cancers. Radiat Oncol. 2015. doi:10.1186/s13014-015-0435-3 (the carina). <https://pmc.ncbi.nlm.nih.gov/articles/PMC4476088>
- Quantification of mediastinal and hilar lymph node movement using four-dimensional computed tomography scan: implications for radiation treatment planning. Int J Radiat Oncol Biol Phys. 2007;69(5). <https://www.osti.gov/biblio/21039660>
- Donnelly ED, Parikh PJ, Lu W, et al. Assessment of intrafraction mediastinal and hilar lymph node movement and comparison to lung tumor motion using four-dimensional CT. Int J Radiat Oncol Biol Phys. 2007;69(2):580-588. <https://pmc.ncbi.nlm.nih.gov/articles/PMC2149909>
- Seppenwoolde Y, Shirato H, Kitamura K, et al. Precise and real-time measurement of 3D tumor motion in lung due to breathing and heartbeat, measured during radiotherapy. Int J Radiat Oncol Biol Phys. 2002;53(4):822-834. <https://pure.eur.nl/en/publications/precise-and-real-time-measurement-of-3d-tumor-motion-in-lung-due-/>
- Yoganathan SA, Maria Das KJ, Agarwal A, Kumar S. Magnitude, impact, and management of respiration-induced target motion in radiotherapy treatment: a comprehensive review. J Med Phys. 2017;42(3):101-115. <https://pmc.ncbi.nlm.nih.gov/articles/PMC5618455>
- White BM, Santhanam A, Thomas D, et al. Modeling and incorporating cardiac-induced lung tissue motion in a breathing motion model. Med Phys. 2014;41(4):043501. <https://pmc.ncbi.nlm.nih.gov/articles/PMC3987767>
- Chen T, Qin S, Xu X, Jabbour SK, Haffty BG, Yue NJ. Frequency filtering based analysis on the cardiac induced lung tumor motion and its impact on the radiotherapy management. Radiother Oncol. 2014;112(3):365-370. <https://www.sciencedirect.com/science/article/abs/pii/S0167814014003284>
- Solberg LE, Balasingham I, Fosse E, Hol PK. Heart-induced movements in the thorax as detected by MRI. arXiv:1405.6747. <https://arxiv.org/html/1405.6747>
- Bischoff A, Weinheimer O, Dutschke A, et al. Low-dose whole-chest dynamic CT for the assessment of large airway collapsibility in patients with suspected tracheobronchial instability. Radiol Cardiothorac Imaging. 2024;6(5):e240041. <https://pmc.ncbi.nlm.nih.gov/articles/PMC11540292>
- Williams ZJ, Orton CM, Garner JL, et al. Feasibility of continuous bronchoscopy during exercise in the assessment of large airway movement in healthy subjects. J Appl Physiol. 2024;136(6):1429-1439. <https://pmc.ncbi.nlm.nih.gov/articles/PMC11649306>

The rate and timing of the heartbeat:

- Bachani N, Soorampally V, Vyas A, Jadwani J, Panicker G, Lokhandwala Y. The diastolic duration as a percentage of the cardiac cycle in healthy adults: a pilot study. Indian Heart J. 2025;77(2):73-77. <https://imsear.searo.who.int/handle/123456789/253347>
- Quer G, Gouda P, Galarnyk M, Topol EJ, Steinhubl SR. Inter- and intraindividual variability in daily resting heart rate and its associations with age, sex, sleep, BMI, and time of year. PLoS One. 2020;15(2):e0227709. <https://pmc.ncbi.nlm.nih.gov/articles/PMC7001906>

How far the airways narrow in a cough:

- Suto Y, Sugihara S, Yoshida K, Kato T, Kamba M, Ohta Y. Dynamic study of the tracheal cavity by fast MRI with coughing in patients with tracheomalacia. Yonago Acta Med. 1996;39:183-187 (its 10 healthy volunteers). <https://www.lib.tottori-u.ac.jp/yam/yam/bef_41/yam39-3/suto7/suto7.html>
- Boiselle PM, O'Donnell CR, Loring SH, Bankier AA. Reproducibility of forced expiratory tracheal collapse: assessment with MDCT in healthy volunteers. Acad Radiol. 2010;17(9):1186-1189. <https://pmc.ncbi.nlm.nih.gov/articles/PMC2918729>
- Litmanovich D, O'Donnell CR, Bankier AA, et al. Bronchial collapsibility at forced expiration in healthy volunteers: assessment with multidetector CT. Radiology. 2010;257(2):560-567. <https://pubs.rsna.org/doi/full/10.1148/radiol.10100219>
- Macklem PT, Fraser RG, Brown WG. Bronchial pressure measurements in emphysema and bronchitis. J Clin Invest. 1965;44(6):897-905 (lobar bronchi, and where the air is held up). <https://www.jci.org/articles/view/105206/version/1/pdf/render.pdf>
- Kambara K, Shimizu K, Makita H, et al. Effect of lung volume on airway luminal area assessed by computed tomography in chronic obstructive pulmonary disease. PLoS One. 2014;9(2):e90040. <https://pmc.ncbi.nlm.nih.gov/articles/PMC3938549>
- Smaldone GC, Smith PL. Location of flow-limiting segments via airway catheters near residual volume in humans. J Appl Physiol. 1985;59(2):502-508. <https://researchconnect.stonybrook.edu/en/publications/location-of-flow-limiting-segments-via-airway-catheters-near-resi/>
- Hegland KW, Troche MS, Davenport PW. Cough expired volume and airflow rates during sequential induced cough. Front Physiol. 2013;4:167. <https://pmc.ncbi.nlm.nih.gov/articles/PMC3701804>
- Shepard JO, Flores EJ, Abbott GF. Imaging of the trachea. Ann Cardiothorac Surg. 2018;7(2):197-209 (how much of the trachea lies in the neck). <https://www.annalscts.com/article/view/16460/html>

## Published sources for the upper airway model

The mouth start's upper airway (`data/anatomy/upper-airway.v0.1.json`) is built from analytic shapes sized from
these published measurements, cited in the file by each value. No mesh, scan or image from any source is used.

- PubMed 18713918 (incisors to vocal cords, sternal notch and carina in 20 intubated adults, by neck position). <https://pubmed.ncbi.nlm.nih.gov/18713918/>
- Pak HJ, Hong BH, Lee WH. Assessment of airway length of Korean adults and children using a fiberoptic bronchoscope. Korean J Anesthesiol 2010;59:249-255. <https://pmc.ncbi.nlm.nih.gov/articles/PMC2966705>
- Daniel MM, Lorenzi MC, Leite CC, Lorenzi-Filho G. Pharyngeal dimensions in healthy men and women. Clinics 2007;62:5-10. <https://scielo.br/j/clin/a/Cy4qBNgY7B8pPNhk7RFNCRx/?lang=en>
- Kuna ST, Woodson LC, Solanki DR, Esch O, Frantz DE, Mathru M. Anesthesiology 2008;109:605-612 (awake MRI values of 9 adults). <https://pmc.ncbi.nlm.nih.gov/articles/PMC2614140>
- Ozeren Keskek C, Aytugar E. 3D morphometric analysis of the epiglottis using CBCT: age and gender differences. BMC Med Imaging 2024. <https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11590560/>
- Vadgaonkar R, Rai AR, Kumar CG, et al. Morphometry of the thyroid cartilage, epiglottis and piriform sinus: an anatomical study. F1000Research 2024. <https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11249526/>
- El-Anwar et al., Int Arch Otorhinolaryngol 2025 (CT measurements of the larynx and subglottis in 100 adults). <https://doi.org/10.1055/s-0045-1810117>
- Alqaryan et al., Surg Radiol Anat 2024 (CT measurements of the subglottis and cervical trachea in 102 adults).
- Brancatisano T, Collett PW, Engel LA. Respiratory movements of the vocal cords. J Appl Physiol 1983;54:1269-1276. <https://pubmed.ncbi.nlm.nih.gov/6863086/>
- PubMed 15630390 (vocal cord abduction on a sniff in 21 adults). <https://pubmed.ncbi.nlm.nih.gov/15630390/>
- Dua K, et al. Am J Physiol Gastrointest Liver Physiol 2011;301:G197-G202 (how much water the throat holds before it runs into the larynx, in 25 volunteers with it
  numbed, sitting at 45 degrees: used to check the pool behind the larynx, not to shape it). <https://pmc.ncbi.nlm.nih.gov/articles/PMC3154610>

## Published sources for fog on the lens

- McFadden ER Jr, Pichurko BM, Bowman HF, Ingenito E, Burns S, Dowling N, Solway J. Thermal mapping of the airways in humans. J Appl Physiol. 1985;58:564 (how warm the air is
  on the way down). <https://pubmed.ncbi.nlm.nih.gov/3980358>
- Nabeel A, Al-Sabah SK, Ashrafian H. Effective cleaning of endoscopic lenses to achieve visual clarity for minimally invasive abdominopelvic surgery: a systematic review. Surg Endosc. 2022
  (why a lens fogs, and fogs again after cleaning). <https://doi.org/10.1007/s00464-021-08519-6>
- Park JW, Choi HJ. Study on the effect of a cold environment on the quality of three video laryngoscopes. Clin Exp Emerg Med. 2019;6:351-355 (how long a cold lens stays misted).
  <https://www.ceemjournal.org/journal/view.php?number=256>
- Huitink JM, Eipe N, Cocciante A, Krage R, Segal R. A problem based approach to awake flexible optical intubation. 2013 (waiting for the lens to warm).
  <https://www.airwaymanagementacademy.com/wp-content/uploads/2017/11/A_problem_based_approach_to_awake_flexible_optical_intubation.pdf>

## Scoring, drills and scope mechanics

- Colt HG. Published ten-point bronchoscopic inspection checklist. Bronchoscopy International, 2010. The
  name-as-you-go drill scores this sim's own wording of checklist steps 4 to 10, and the mouth start adds steps 1
  to 3 (starting at the mouth, where the published list starts at the nose); the published form is not
  reproduced.
- Cold KM, et al. J Thorac Dis 2020;12:6797 (diagnostic completeness, structured progress and mean
  intersegmental time).
- Cold KM, et al. J Vis Exp 2023;e65358 (the four landmarks approach).
- Ost D, et al. 2001 (simulator measures of procedure time, segments seen, red-out and wall contact).
- Hellier D, et al. 2018 and Wehrmeyer JA, et al. 1998 (flexible endoscope torsional and bending stiffness).
- Deasy 2023 (bending section lengths), Oki M, et al. 2015 and Oki M, Saka H. J Thorac Dis 2020 (thin and
  ultrathin scopes), Sakaguchi T, Slebos DJ. Int J Chron Obstruct Pulmon Dis 2025 (angulation and reach), and
  PMID 32243275 (lateral force in rigid bronchoscopy).

Full references for these are given where each is used in `docs/`. Segment names follow Jackson and Huber (1943) and Boyden (1955). Every physical value not tied to a source above
is an estimate and is marked so in the data files.
