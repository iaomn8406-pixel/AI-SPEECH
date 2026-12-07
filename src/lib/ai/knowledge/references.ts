/**
 * المراجع العلمية اللي المعرفة السريرية للـ AI مبنية عليها.
 * كل مرجع هنا حقيقي ومنشور؛ ممنوع نضيف مرجع مش متأكدين منه.
 * id بيتذكر جوه نص المعرفة بين [ ] عشان الـ AI يقدر يقول اعتمد على إيه.
 */
export interface Reference {
  id: string;
  cite: string;
  topic: RefTopic;
}

export type RefTopic =
  | 'milestones'
  | 'arabic_speech'
  | 'ssd'
  | 'language'
  | 'fluency'
  | 'motor'
  | 'autism'
  | 'literacy'
  | 'behavior'
  | 'development'
  | 'hearing'
  | 'bilingual'
  | 'screens'
  | 'diagnosis'
  | 'special'
  | 'emotional'
  | 'cognition';

export const TOPIC_LABELS: Record<RefTopic, string> = {
  milestones: 'مراحل النمو والتطور الطبيعي',
  arabic_speech: 'اكتساب أصوات اللغة العربية',
  ssd: 'اضطرابات النطق والأصوات',
  language: 'تأخر اللغة وتنميتها',
  fluency: 'التأتأة والطلاقة',
  motor: 'اضطرابات الكلام الحركية (الأبراكسيا)',
  autism: 'التوحد والتواصل الاجتماعي',
  literacy: 'القراءة وعسر القراءة',
  behavior: 'السلوك والتربية الإيجابية',
  development: 'علم نفس النمو',
  hearing: 'السمع',
  bilingual: 'ثنائية اللغة',
  screens: 'الشاشات والنوم والنشاط',
  diagnosis: 'التصنيف والتشخيص',
  special: 'حالات خاصة (فرط الحركة، داون، الشفة الأرنبية، اللسان المربوط، الخرس الانتقائي)',
  emotional: 'القلق والنوم والصحة النفسية',
  cognition: 'الإدراك واللعب والمفردات والحكي',
};

export const REFERENCES: Reference[] = [
  // مراحل النمو
  { id: 'CDC22', topic: 'milestones', cite: 'Zubler, J. M., et al. (2022). Evidence-informed milestones for developmental surveillance tools. Pediatrics, 149(3). — مراحل CDC «Learn the Signs. Act Early.»' },
  { id: 'ASHA-MS', topic: 'milestones', cite: 'American Speech-Language-Hearing Association (ASHA). Communication milestones: Birth to 5 years.' },
  { id: 'Owens', topic: 'milestones', cite: 'Owens, R. E. (2020). Language Development: An Introduction (10th ed.). Pearson.' },
  { id: 'CDI', topic: 'milestones', cite: 'Fenson, L., et al. (2007). MacArthur-Bates Communicative Development Inventories (2nd ed.). Brookes.' },
  { id: 'ASQ', topic: 'milestones', cite: 'Squires, J., & Bricker, D. (2009). Ages & Stages Questionnaires (ASQ-3). Brookes.' },

  // أصوات العربية
  { id: 'Amayreh98', topic: 'arabic_speech', cite: 'Amayreh, M. M., & Dyson, A. T. (1998). The acquisition of Arabic consonants. Journal of Speech, Language, and Hearing Research, 41(3), 642–653.' },
  { id: 'Amayreh03', topic: 'arabic_speech', cite: 'Amayreh, M. M. (2003). Completion of the consonant inventory of Arabic. Journal of Speech, Language, and Hearing Research, 46(3), 517–529.' },
  { id: 'Dyson00', topic: 'arabic_speech', cite: 'Dyson, A. T., & Amayreh, M. M. (2000). Phonological errors and sound changes in Arabic-speaking children. Clinical Linguistics & Phonetics, 14(2), 79–109.' },
  { id: 'Saleh07', topic: 'arabic_speech', cite: 'Saleh, M., Shoeib, R., Hegazi, M., & Ali, P. (2007). Early phonological development in Arabic Egyptian children: 12–30 months. Folia Phoniatrica et Logopaedica, 59(5), 234–240.' },
  { id: 'McLeod18', topic: 'arabic_speech', cite: 'McLeod, S., & Crowe, K. (2018). Children’s consonant acquisition in 27 languages: A cross-linguistic review. American Journal of Speech-Language Pathology, 27(4), 1546–1571.' },

  // اضطرابات النطق
  { id: 'Bowen', topic: 'ssd', cite: 'Bowen, C. (2015). Children’s Speech Sound Disorders (2nd ed.). Wiley-Blackwell.' },
  { id: 'Bernthal', topic: 'ssd', cite: 'Bernthal, J. E., Bankson, N. W., & Flipsen, P. (2017). Articulation and Phonological Disorders (8th ed.). Pearson.' },
  { id: 'Williams', topic: 'ssd', cite: 'Williams, A. L., McLeod, S., & McCauley, R. J. (Eds.) (2021). Interventions for Speech Sound Disorders in Children (2nd ed.). Brookes.' },
  { id: 'Hodson', topic: 'ssd', cite: 'Hodson, B. W. (2010). Evaluating and Enhancing Children’s Phonological Systems: Research and Theory to Practice. PhonoComp. — منهج الدورات (Cycles)' },
  { id: 'Gierut01', topic: 'ssd', cite: 'Gierut, J. A. (2001). Complexity in phonological treatment: Clinical factors. Language, Speech, and Hearing Services in Schools, 32(4), 229–241.' },
  { id: 'Lee15', topic: 'ssd', cite: 'Lee, A. S.-Y., & Gibbon, F. E. (2015). Non-speech oral motor treatment for children with developmental speech sound disorders. Cochrane Database of Systematic Reviews.' },
  { id: 'Lof08', topic: 'ssd', cite: 'Lof, G. L., & Watson, M. M. (2008). A nationwide survey of nonspeech oral motor exercise use. Language, Speech, and Hearing Services in Schools, 39(3), 392–407.' },

  // اللغة
  { id: 'Paul', topic: 'language', cite: 'Paul, R., Norbury, C., & Gosse, C. (2018). Language Disorders from Infancy through Adolescence (5th ed.). Elsevier.' },
  { id: 'CATALISE', topic: 'language', cite: 'Bishop, D. V. M., et al. (2017). Phase 2 of CATALISE: A multinational and multidisciplinary Delphi consensus study of problems with language development. Journal of Child Psychology and Psychiatry, 58(10), 1068–1080.' },
  { id: 'Roberts11', topic: 'language', cite: 'Roberts, M. Y., & Kaiser, A. P. (2011). The effectiveness of parent-implemented language interventions: A meta-analysis. American Journal of Speech-Language Pathology, 20(3), 180–199.' },
  { id: 'Hanen', topic: 'language', cite: 'Weitzman, E. (2017). It Takes Two to Talk: A Practical Guide for Parents of Children with Language Delays (5th ed.). The Hanen Centre.' },
  { id: 'Whitehurst88', topic: 'language', cite: 'Whitehurst, G. J., et al. (1988). Accelerating language development through picture book reading. Developmental Psychology, 24(4), 552–559. — القراءة الحوارية' },
  { id: 'Romeo18', topic: 'language', cite: 'Romeo, R. R., et al. (2018). Beyond the 30-million-word gap: Children’s conversational exposure is associated with language-related brain function. Psychological Science, 29(5), 700–710.' },
  { id: 'Kuhl04', topic: 'language', cite: 'Kuhl, P. K. (2004). Early language acquisition: Cracking the speech code. Nature Reviews Neuroscience, 5, 831–843.' },
  { id: 'Rescorla', topic: 'language', cite: 'Rescorla, L. (2011). Late talkers: Do good predictors of outcome exist? Developmental Disabilities Research Reviews, 17(2), 141–150.' },

  // الطلاقة
  { id: 'Guitar', topic: 'fluency', cite: 'Guitar, B. (2019). Stuttering: An Integrated Approach to Its Nature and Treatment (5th ed.). Wolters Kluwer.' },
  { id: 'Yairi05', topic: 'fluency', cite: 'Yairi, E., & Ambrose, N. G. (2005). Early Childhood Stuttering: For Clinicians by Clinicians. Pro-Ed.' },
  { id: 'Lidcombe', topic: 'fluency', cite: 'Onslow, M., Webber, M., Harrison, E., et al. The Lidcombe Program Treatment Guide. Lidcombe Program Trainers Consortium (2015+).' },

  // الحركي
  { id: 'ASHA-CAS', topic: 'motor', cite: 'American Speech-Language-Hearing Association (2007). Childhood Apraxia of Speech [Technical Report].' },
  { id: 'Maas08', topic: 'motor', cite: 'Maas, E., Robin, D. A., Austermann Hula, S. N., et al. (2008). Principles of motor learning in treatment of motor speech disorders. American Journal of Speech-Language Pathology, 17(3), 277–298.' },
  { id: 'Murray14', topic: 'motor', cite: 'Murray, E., McCabe, P., & Ballard, K. J. (2014). A systematic review of treatment outcomes for children with childhood apraxia of speech. American Journal of Speech-Language Pathology, 23(3), 486–504.' },
  { id: 'DTTC', topic: 'motor', cite: 'Strand, E. A., Stoeckel, R., & Baas, B. (2006). Treatment of severe childhood apraxia of speech: A treatment efficacy study. Journal of Medical Speech-Language Pathology, 14(4), 297–307. — منهج DTTC' },

  // التوحد
  { id: 'MCHAT', topic: 'autism', cite: 'Robins, D. L., et al. (2014). Validation of the Modified Checklist for Autism in Toddlers, Revised with Follow-up (M-CHAT-R/F). Pediatrics, 133(1), 37–45.' },
  { id: 'Schreibman15', topic: 'autism', cite: 'Schreibman, L., et al. (2015). Naturalistic developmental behavioral interventions: Empirically validated treatments for autism spectrum disorder. Journal of Autism and Developmental Disorders, 45(8), 2411–2428.' },
  { id: 'ESDM', topic: 'autism', cite: 'Rogers, S. J., & Dawson, G. (2010). Early Start Denver Model for Young Children with Autism. Guilford Press.' },
  { id: 'JASPER', topic: 'autism', cite: 'Kasari, C., Gulsrud, A. C., Wong, C., Kwon, S., & Locke, J. (2010). Randomized controlled caregiver mediated joint engagement intervention for toddlers with autism. Journal of Autism and Developmental Disorders, 40(9), 1045–1056.' },
  { id: 'Sandbank20', topic: 'autism', cite: 'Sandbank, M., et al. (2020). Project AIM: Autism intervention meta-analysis for studies of young children. Psychological Bulletin, 146(1), 1–29.' },
  { id: 'Millar06', topic: 'autism', cite: 'Millar, D. C., Light, J. C., & Schlosser, R. W. (2006). The impact of augmentative and alternative communication intervention on the speech production of individuals with developmental disabilities. Journal of Speech, Language, and Hearing Research, 49(2), 248–264.' },
  { id: 'PECS', topic: 'autism', cite: 'Bondy, A. S., & Frost, L. A. (1994). The Picture Exchange Communication System. Focus on Autistic Behavior, 9(3), 1–19.' },
  { id: 'Gray', topic: 'autism', cite: 'Gray, C. (2015). The New Social Story Book (15th anniversary ed.). Future Horizons.' },

  // القراءة
  { id: 'NRP', topic: 'literacy', cite: 'National Reading Panel (2000). Teaching Children to Read: An Evidence-Based Assessment of the Scientific Research Literature on Reading. NICHD.' },
  { id: 'Ehri05', topic: 'literacy', cite: 'Ehri, L. C. (2005). Learning to read words: Theory, findings, and issues. Scientific Studies of Reading, 9(2), 167–188.' },
  { id: 'Kilpatrick', topic: 'literacy', cite: 'Kilpatrick, D. A. (2015). Essentials of Assessing, Preventing, and Overcoming Reading Difficulties. Wiley.' },
  { id: 'Snowling', topic: 'literacy', cite: 'Snowling, M. J., & Hulme, C. (2012). Interventions for children’s language and literacy difficulties. International Journal of Language & Communication Disorders, 47(1), 27–34.' },
  { id: 'SaieghHaddad03', topic: 'literacy', cite: 'Saiegh-Haddad, E. (2003). Linguistic distance and initial reading acquisition: The case of Arabic diglossia. Applied Psycholinguistics, 24(3), 431–451.' },
  { id: 'AbuRabia01', topic: 'literacy', cite: 'Abu-Rabia, S. (2001). The role of vowels in reading Semitic scripts: Data from Arabic and Hebrew. Reading and Writing, 14, 39–59.' },

  // السلوك
  { id: 'PCIT', topic: 'behavior', cite: 'Eyberg, S. M., & Funderburk, B. (2011). Parent-Child Interaction Therapy Protocol. PCIT International.' },
  { id: 'IY', topic: 'behavior', cite: 'Webster-Stratton, C. (2005). The Incredible Years: A Trouble-Shooting Guide for Parents of Children Aged 2–8 Years. Incredible Years.' },
  { id: 'TripleP', topic: 'behavior', cite: 'Sanders, M. R. (2012). Development, evaluation, and multinational dissemination of the Triple P–Positive Parenting Program. Annual Review of Clinical Psychology, 8, 345–379.' },
  { id: 'Kazdin', topic: 'behavior', cite: 'Kazdin, A. E. (2005). Parent Management Training. Oxford University Press.' },
  { id: 'Greene', topic: 'behavior', cite: 'Greene, R. W. (2014). The Explosive Child (5th ed.). Harper. — منهج حل المشكلات التعاوني (CPS)' },
  { id: 'Gottman', topic: 'behavior', cite: 'Gottman, J. (1997). Raising an Emotionally Intelligent Child. Simon & Schuster. — تدريب المشاعر' },
  { id: 'AAP18', topic: 'behavior', cite: 'Sege, R. D., & Siegel, B. S. (2018). Effective discipline to raise healthy children. Pediatrics, 142(6), e20183112. (AAP policy)' },
  { id: 'Henderlong02', topic: 'behavior', cite: 'Henderlong, J., & Lepper, M. R. (2002). The effects of praise on children’s intrinsic motivation: A review and synthesis. Psychological Bulletin, 128(5), 774–795.' },
  { id: 'Dweck', topic: 'behavior', cite: 'Dweck, C. S. (2006). Mindset: The New Psychology of Success. Random House.' },

  // علم نفس النمو
  { id: 'Berk', topic: 'development', cite: 'Berk, L. E. (2013). Child Development (9th ed.). Pearson.' },
  { id: 'Shonkoff', topic: 'development', cite: 'Shonkoff, J. P., & Phillips, D. A. (Eds.) (2000). From Neurons to Neighborhoods: The Science of Early Childhood Development. National Academies Press.' },
  { id: 'Vygotsky', topic: 'development', cite: 'Vygotsky, L. S. (1978). Mind in Society: The Development of Higher Psychological Processes. Harvard University Press. — منطقة النمو القريبة' },
  { id: 'Wood76', topic: 'development', cite: 'Wood, D., Bruner, J. S., & Ross, G. (1976). The role of tutoring in problem solving. Journal of Child Psychology and Psychiatry, 17(2), 89–100. — السقالات (Scaffolding)' },
  { id: 'Bowlby', topic: 'development', cite: 'Bowlby, J. (1969). Attachment and Loss, Vol. 1: Attachment. Basic Books.' },
  { id: 'Siegel', topic: 'development', cite: 'Siegel, D. J., & Bryson, T. P. (2011). The Whole-Brain Child. Delacorte Press.' },

  // السمع
  { id: 'JCIH19', topic: 'hearing', cite: 'Joint Committee on Infant Hearing (2019). Year 2019 position statement: Principles and guidelines for early hearing detection and intervention programs. Journal of Early Hearing Detection and Intervention, 4(2), 1–44.' },

  // ثنائية اللغة
  { id: 'Paradis', topic: 'bilingual', cite: 'Paradis, J., Genesee, F., & Crago, M. B. (2011). Dual Language Development and Disorders (2nd ed.). Brookes.' },

  // الشاشات
  { id: 'AAP16', topic: 'screens', cite: 'AAP Council on Communications and Media (2016). Media and young minds. Pediatrics, 138(5), e20162591.' },
  { id: 'WHO19', topic: 'screens', cite: 'World Health Organization (2019). Guidelines on physical activity, sedentary behaviour and sleep for children under 5 years of age.' },

  // التشخيص
  { id: 'DSM5TR', topic: 'diagnosis', cite: 'American Psychiatric Association (2022). Diagnostic and Statistical Manual of Mental Disorders (5th ed., text rev.; DSM-5-TR).' },
  // حالات خاصة
  { id: 'AAP19', topic: 'special', cite: 'Wolraich, M. L., et al. (2019). Clinical practice guideline for the diagnosis, evaluation, and treatment of attention-deficit/hyperactivity disorder in children and adolescents. Pediatrics, 144(4), e20192528.' },
  { id: 'Martin09', topic: 'special', cite: 'Martin, G. E., Klusek, J., Estigarribia, B., & Roberts, J. E. (2009). Language characteristics of individuals with Down syndrome. Topics in Language Disorders, 29(2), 112–132.' },
  { id: 'Kummer', topic: 'special', cite: 'Kummer, A. W. (2020). Cleft Palate and Craniofacial Conditions: A Comprehensive Guide to Clinical Management (4th ed.). Jones & Bartlett Learning.' },
  { id: 'Messner20', topic: 'special', cite: 'Messner, A. H., et al. (2020). Clinical consensus statement: Ankyloglossia in children. Otolaryngology–Head and Neck Surgery, 162(5), 597–611.' },
  { id: 'Johnson16', topic: 'special', cite: 'Johnson, M., & Wintgens, A. (2016). The Selective Mutism Resource Manual (2nd ed.). Speechmark.' },
  // القلق والنوم
  { id: 'James20', topic: 'emotional', cite: 'James, A. C., Reardon, T., Soler, A., James, G., & Creswell, C. (2020). Cognitive behavioural therapy for anxiety disorders in children and adolescents. Cochrane Database of Systematic Reviews.' },
  { id: 'Kendall06', topic: 'emotional', cite: 'Kendall, P. C., & Hedtke, K. A. (2006). Cognitive-Behavioral Therapy for Anxious Children: Therapist Manual (3rd ed.). Workbook Publishing. — برنامج Coping Cat' },
  { id: 'Paruthi16', topic: 'emotional', cite: 'Paruthi, S., et al. (2016). Recommended amount of sleep for pediatric populations: A consensus statement of the American Academy of Sleep Medicine. Journal of Clinical Sleep Medicine, 12(6), 785–786.' },
  // الإدراك واللعب والمفردات
  { id: 'Diamond13', topic: 'cognition', cite: 'Diamond, A. (2013). Executive functions. Annual Review of Psychology, 64, 135–168.' },
  { id: 'Wellman01', topic: 'cognition', cite: 'Wellman, H. M., Cross, D., & Watson, J. (2001). Meta-analysis of theory-of-mind development: The truth about false belief. Child Development, 72(3), 655–684.' },
  { id: 'Parten32', topic: 'cognition', cite: 'Parten, M. B. (1932). Social participation among pre-school children. Journal of Abnormal and Social Psychology, 27(3), 243–269.' },
  { id: 'Beck13', topic: 'cognition', cite: 'Beck, I. L., McKeown, M. G., & Kucan, L. (2013). Bringing Words to Life: Robust Vocabulary Instruction (2nd ed.). Guilford Press.' },
  { id: 'Stein79', topic: 'cognition', cite: 'Stein, N. L., & Glenn, C. G. (1979). An analysis of story comprehension in elementary school children. In R. O. Freedle (Ed.), New Directions in Discourse Processing (pp. 53–120). Ablex.' },
  { id: 'Lyon03', topic: 'literacy', cite: 'Lyon, G. R., Shaywitz, S. E., & Shaywitz, B. A. (2003). A definition of dyslexia. Annals of Dyslexia, 53, 1–14.' },

  { id: 'ICFCY', topic: 'diagnosis', cite: 'World Health Organization (2007). International Classification of Functioning, Disability and Health: Children & Youth Version (ICF-CY).' },
];
