import { SUPPLEMENT_MARKER } from "../server/paperText";
export { SUPPLEMENT_MARKER };

/**
 * Candidate passages for method-specific peer review. A match is a lead for
 * reading, not a score or a claim that all parts of the question are answered.
 * Keep this module independent of Node, the DOM and any external services.
 */
interface SkillInfo {
  id: string;
  title: string;
  titleEn: string;
}

interface Question {
  label: string;
  labelEn: string;
  question: string;
  questionEn: string;
}

export interface ReviewCheck extends Question {
  evidence: string | null;
  source: string | null;
}

export interface MethodReview extends SkillInfo {
  checks: ReviewCheck[];
}

interface Rule extends SkillInfo {
  detect: RegExp;
  checks: (Question & { pattern: RegExp })[];
}

function check(
  label: string,
  labelEn: string,
  question: string,
  questionEn: string,
  pattern: RegExp
) {
  return { label, labelEn, question, questionEn, pattern };
}

const rules: Rule[] = [
  {
    id: "compchem-periodic-dft",
    title: "周期性 DFT",
    titleEn: "Periodic DFT",
    detect:
      /\b(?:periodic\s+(?:DFT|density.functional)|vasp|quantum\s+espresso|pw\.x|castep|abinit|k[ -]?points?|encut|ecutwfc|monkhorst.pack|plane[ -]wave\s+(?:DFT|cutoff))\b|周期性?\s*(?:DFT|密度泛函)|平面波截断能|k\s*点网格/i,
    checks: [
      check(
        "周期模型",
        "Cell model",
        "晶胞、超胞和表面真空层如何设置？哪些原子在弛豫时固定？",
        "What cell, supercell or slab vacuum was used? Which atoms were fixed during relaxation?",
        /\b(?:supercells?|unit cells?|vacuum (?:spacing|layer|gap)|slabs?|lattice (?:parameters?|constants?|vectors?))\b|晶胞|超胞|真空层|晶格常数/i
      ),
      check(
        "泛函与赝势",
        "Functional and core treatment",
        "每种元素用了哪套赝势或全电子处理？泛函、色散和自旋设置是否一致？",
        "How was each core treated? Were the functional, dispersion and spin settings consistent?",
        /\b(?:PAW|POTCAR|PBE(?:sol)?|HSE06|USPP|pseudopotentials?|projector\s+augmented.wave|exchange.correlation|all.electron)\b|赝势|交换关联|全电子/i
      ),
      check(
        "平面波截断能",
        "Plane-wave cutoff",
        "波函数与电荷密度截断能分别是多少，单位是否明确？",
        "Are the wavefunction and charge density cutoffs distinguished and given with units?",
        /\b(?:encut|ecutwfc|ecutrho|(?:plane[ -]wave|energy|kinetic)\s+(?:energy\s+)?cut[ -]?off|cut[ -]?off\s+energy|cut[ -]?off\s+(?:(?:of|was|is|=)\s+)?\d+(?:\.\d+)?\s*(?:eV|Ry|Ha))\b|\d\s*(?:eV|Ry|Ha)\s+cut[ -]?off|截断能|截止能|(?:平面波|能量)(?:截断|截止)/i
      ),
      check(
        "k 点采样",
        "Brillouin zone sampling",
        "网格密度、中心和偏移如何选取？不同晶胞的采样密度可比吗？",
        "How were the mesh density, centering and shifts chosen across cells?",
        /\b(?:k[ -]?(?:points?|mesh|grid|spacing)|monkhorst.pack|gamma[ -]?(?:only|cent(?:er|re)d))\b|Γ\s*(?:点|中心|[ -]?(?:only|centered))|k\s*点/i
      ),
      check(
        "收敛依据",
        "Convergence",
        "电子与离子阈值各是多少？加密网格或提高截断能后，目标量如何变化？",
        "What were the electronic and ionic thresholds? How did the observable change on grid or cutoff refinement?",
        /\b(?:EDIFFG?|conv_thr|forc_conv_thr|convergence\s+(?:tests?|criteria|thresholds?|checks?)|converged\s+(?:to|within|with respect to)|residual\s+forces?)\b|收敛(?:测试|检查|标准|阈值|至|精度)|残余力/i
      ),
    ],
  },
  {
    id: "compchem-molecular-qc",
    title: "分子量子化学",
    titleEn: "Molecular quantum chemistry",
    detect:
      /\b(?:molecular\s+(?:DFT|quantum chemistry)|orca|gaussian\s*(?:03|09|16)|pyscf|psi4|molpro|q-chem|(?:dlpno-)?ccsd|mp2|casscf|def2-\w+|(?:aug-)?cc-pv\w+|6-31(?:1)?\+{0,2}g|coupled.cluster)\b|分子量子化学|耦合簇|分子轨道计算/i,
    checks: [
      check(
        "分子状态",
        "Molecular state",
        "各物种的电荷、自旋多重度和质子化状态是什么？",
        "What charge, spin multiplicity and protonation state were assigned to each species?",
        /\b(?:(?:net|molecular|total)\s+charge|charge\s+and\s+(?:spin\s+)?multiplicity|multiplicity|singlets?|doublets?|triplets?|protonation)\b|总电荷|多重度|质子化|单重态|三重态/i
      ),
      check(
        "构象与结构",
        "Conformers",
        "初始构象怎样生成、去重和优化？相对能量如何筛选？",
        "How were conformers generated, deduplicated, optimized and filtered by energy?",
        /\b(?:conformers?|conformational\s+search|CREST|geometr(?:y|ies)\s+optimi[sz]\w*|optimi[sz]ed\s+(?:structures?|geometries))\b|构象|几何优化|结构优化/i
      ),
      check(
        "理论水平",
        "Level of theory",
        "几何优化、频率与单点能分别用了什么方法、基组及有效芯势？",
        "Which methods, basis sets and effective core potentials were used at each stage?",
        /\b(?:basis\s+sets?|def2-\w+|(?:aug-)?cc-pv\w+|6-31(?:1)?\+{0,2}g|ECPs?|B3LYP|CCSD|MP2|CASSCF|single[ -]point)\b|基组|有效芯势|单点能/i
      ),
      check(
        "环境",
        "Environment",
        "气相、显式或隐式溶剂模型如何对应实验环境？",
        "How do gas phase, explicit solvent or continuum settings correspond to the experiment?",
        /\b(?:gas[ -]phase|SMD|C?PCM|COSMO|solvation|explicit\s+solvent|implicit\s+solvent)\b|溶剂化|显式溶剂|隐式溶剂|气相计算/i
      ),
      check(
        "热化学校正",
        "Thermochemistry",
        "频率如何确认驻点类型？温度、低频处理与标准态如何进入自由能？",
        "How did frequencies establish the stationary point type? What temperature, low-mode treatment and standard state enter the free energy?",
        /\b(?:frequency\s+(?:analysis|calculations?)|harmonic\s+frequencies|zero.point|ZPE|q?RRHO|thermal\s+corrections?|standard\s+state)\b|频率分析|频率计算|零点能|热校正|标准态/i
      ),
    ],
  },
  {
    id: "compchem-md",
    title: "分子动力学",
    titleEn: "Molecular dynamics",
    detect:
      /\b(?:molecular\s+dynamics|MD|AIMD|GROMACS|LAMMPS|NAMD|OpenMM|ab\s+initio\s+MD)\b|分子动力学/i,
    checks: [
      check(
        "相互作用",
        "Interactions",
        "力场、溶剂和长程静电如何处理？从头算模拟使用什么电子结构方法？",
        "Which force field, solvent and electrostatics were used, or which electronic method for ab initio dynamics?",
        /\b(?:force[ -]?fields?|OPLS\w*|AMBER\w*|CHARMM\w*|TIP[34]\w*|Ewald|PME|PPPM|ab\s+initio\s+molecular\s+dynamics)\b|力场|长程静电|从头算分子动力学/i
      ),
      check(
        "系综与控温",
        "Ensemble",
        "各阶段采用哪种系综、温压条件和耦合参数？",
        "Which ensemble, temperature, pressure and coupling settings apply in each stage?",
        /\b(?:NVE|NPT|NVT|thermostats?|barostats?|Nos[eé].Hoover|Langevin)\b|系综|恒温器|恒压器|控温/i
      ),
      check(
        "步长与约束",
        "Integration",
        "积分算法、步长和键约束如何配合？是否核对过稳定性？",
        "Which integrator, time step and bond constraints were used? How was stability checked?",
        /\b(?:time[ -]?steps?|integrators?|LINCS|SHAKE|RATTLE|velocity.verlet)\b|(?:积分|时间)步长|键长约束|\d\s*fs\b/i
      ),
      check(
        "平衡与生产",
        "Sampling duration",
        "每条轨迹中舍弃多少平衡时间？生产段时长和存帧间隔是多少？",
        "How much equilibration was discarded per trajectory? What were the production length and output stride?",
        /\b(?:equilibrat\w+|production\s+(?:MD|runs?|trajector\w+|phase|time|stage|simulations?)|sampling\s+interval)\b|平衡(?:阶段|时间|模拟)|生产(?:阶段|段|模拟|时间)|采样间隔|\d\s*(?:ps|ns|μs)\b/i
      ),
      check(
        "独立性与误差",
        "Sampling uncertainty",
        "重复轨迹有多少？如何处理时间相关性并估算不确定度？",
        "How many independent trajectories were run? How was correlation treated when estimating uncertainty?",
        /\b(?:independent\s+(?:MD\s+)?(?:replicas?|runs?|simulations?|trajectories)|(?:same|identical)\s+(?:initial\s+)?(?:coordinates|velocities)|standard\s+errors?|SEM(?!\s+(?:imag|micrograph))|autocorrelat\w+|block[ -](?:analysis|averag\w+)|effective\s+sample\s+size)\b|独立(?:重复|轨迹|模拟)|同一初始构型|标准误|自相关|分块平均|有效样本量/i
      ),
    ],
  },
  {
    id: "compchem-free-energy",
    title: "增强采样与自由能",
    titleEn: "Enhanced sampling and free energy",
    detect:
      /\b(?:umbrella\s+sampling|metadynamics|replica[ -]exchange|enhanced\s+sampling|alchemical|free[ -]energy\s+perturbation|thermodynamic\s+integration|potential\s+of\s+mean\s+force|WHAM|MBAR|FEP)\b|伞形?采样|元动力学|增强采样|副本交换|平均力势|热力学积分|自由能微扰/i,
    checks: [
      check(
        "目标与坐标",
        "Target and coordinates",
        "端态、集体变量或耦合参数如何定义，能否区分目标状态？",
        "How were end states and collective variables or coupling parameters defined?",
        /\b(?:collective\s+variables?|reaction\s+coordinates?|coupling\s+parameters?|end[ -]?states?|lambda\s+values?)\b|集体变量|反应坐标|耦合参数|端态|λ\s*(?:值|窗口)/i
      ),
      check(
        "偏置与窗口",
        "Bias schedule",
        "窗口间隔、偏置强度、更新周期或 λ 序列是什么？",
        "What window spacing, bias strength, update period or λ schedule was used?",
        /\b(?:windows?|bias\s+factor|hill\s+(?:height|width)|force\s+constants?|deposition\s+(?:rate|stride)|lambda\s+schedule)\b|窗口|偏置因子|力常数|沉积频率|λ\s*序列/i
      ),
      check(
        "覆盖与交换",
        "Overlap",
        "邻近状态重叠、交换接受率或重复跨越如何支持采样覆盖？",
        "What evidence of overlap, exchange acceptance or repeated crossings supports coverage?",
        /\b(?:(?:histogram|window|distribution|phase.space)\s+overlap|overlap\s+matrix|exchange\s+(?:rate|acceptance)|round[ -]trips?|recrossings?)\b|分布重叠|窗口重叠|重叠矩阵|交换接受率|往返次数/i
      ),
      check(
        "自由能估计",
        "Estimator",
        "如何消除偏置、积分或重加权，参考零点和约束校正怎样选取？",
        "How was bias removed or integration performed? Which reference and restraint corrections were used?",
        /\b(?:WHAM|MBAR|Bennett\w*|reweight\w*|thermodynamic\s+integration|restraint\s+corrections?)\b|重加权|热力学积分|约束校正|加权直方图/i
      ),
      check(
        "收敛性",
        "Robustness",
        "分时段或重复计算的自由能差是否一致？误差如何估计？",
        "Do independent runs or successive time blocks agree? How was uncertainty estimated?",
        /\b(?:bootstrap\w*|hysteresis|block\s+(?:analysis|averag\w+)|effective\s+sample\s+size|convergence\s+(?:analysis|tests?)|independent\s+(?:replicas?|runs?))\b|自助法|滞后效应|分块分析|收敛测试|独立重复/i
      ),
    ],
  },
  {
    id: "compchem-mlip",
    title: "机器学习势",
    titleEn: "Machine-learned potentials",
    detect:
      /\b(?:MLIPs?|MLPs?\s+(?:potential|force field)|machine[ -]learn(?:ed|ing)\s+(?:interatomic\s+|atomic\s+)?(?:potentials?|force\s+fields?)|neural[ -]network\s+potentials?|DeepMD|Deep\s+Potential|NequIP|MACE|GAP\s+potential)\b|机器学习(?:原子间)?势|神经网络势|深度势能/i,
    checks: [
      check(
        "参考数据",
        "Reference labels",
        "结构覆盖哪些物种和条件？能量、力和应力标签来自何种参考计算？",
        "Which compositions and conditions are represented? How were reference energies, forces and stresses computed?",
        /\b(?:(?:reference|training|DFT|ab\s+initio)\s+(?:data\w*|labels?|energies|forces?|configurations?|calculations?)|training\s+set|label(?:l)?ed\s+with)\b|训练集|训练数据|参考(?:计算|数据|能量)|标注方法/i
      ),
      check(
        "数据划分",
        "Split integrity",
        "是否按轨迹、构型家族或成分分组？如何排查相邻帧或重复结构跨集？",
        "How were trajectories, structural families or compositions split? Were related frames or duplicates checked across sets?",
        /\b(?:train(?:ing)?[ /-](?:val\w*|test)|data(?:set)?\s+split|held[ -]out|test\s+(?:set|data)|validation\s+set|leakage|deduplicat\w+)\b|数据划分|测试集|验证集|留出(?:集|测试)|数据泄漏|去重/i
      ),
      check(
        "模型与训练",
        "Training recipe",
        "架构、截断半径、损失权重及预训练权重版本是否明确？",
        "Which architecture, neighbor cutoff, loss weights and pretrained checkpoint were used?",
        /\b(?:architecture|cutoff\s+radius|neighbou?r\s+cutoff|loss\s+(?:function|weights?)|pre[ -]?trained|checkpoints?|hyperparameters?)\b|架构|截断半径|损失(?:函数|权重)|预训练|检查点|超参数/i
      ),
      check(
        "误差口径",
        "Error definition",
        "能量按原子还是按体系计？力误差按分量还是按向量计，单位是什么？",
        "Are energy errors per atom or system and force errors per component or vector? What are their units?",
        /\b(?:RMSE|MAE|root.mean.square|mean\s+absolute\s+error|meV\s*\/\s*atom|force\s+errors?)\b|均方根误差|平均绝对误差|每原子能量|力误差/i
      ),
      check(
        "适用范围",
        "Deployment limits",
        "外推条件下如何识别失效？是否在实际轨迹中检查过稳定性和能量漂移？",
        "How were out-of-domain cases identified? Were trajectory stability and energy drift tested?",
        /\b(?:out.of.(?:domain|distribution)|extrapolat\w+|model\s+deviation|energy\s+drift|MD\s+stability|uncertainty\s+quantification)\b|分布外|外推|模型偏差|能量漂移|轨迹稳定性|不确定度量化/i
      ),
    ],
  },
  {
    id: "compchem-spectroscopy",
    title: "激发态与光谱",
    titleEn: "Excited states and spectroscopy",
    detect:
      /\b(?:TD[ -]?DFT|time[ -]dependent\s+density\s+functional|excited[ -]states?|vertical\s+excitations?|oscillator\s+strengths?|EOM[ -]?CCSD|UV[ -]?vis\s+(?:calculations?|simulation))\b|激发态|垂直激发|振子强度|含时密度泛函/i,
    checks: [
      check(
        "激发方法",
        "Electronic method",
        "使用哪种激发态方法、近似和基组？如何处理电荷转移态？",
        "Which excited-state method, approximations and basis were used? How were charge-transfer states handled?",
        /\b(?:TD[ -]?DFT|TDA|Tamm.Dancoff|time[ -]dependent\s+density\s+functional|EOM[ -]?CCSD|CASPT2|ADC\(2\)|Bethe.Salpeter|CIS)\b|含时密度泛函|组态相互作用/i
      ),
      check(
        "能级覆盖",
        "State coverage",
        "计算了多少个根，包含哪些多重度和能量范围？",
        "How many roots, spin manifolds and what energy range were included?",
        /\b(?:nroots?|nstates|(?:\d+|ten|twenty|five)\s+(?:(?:singlet|triplet|excited)\s+){0,2}(?:states|roots)|lowest\s+(?:singlet|triplet))\b|激发态数目|\d+\s*个?(?:单重|三重|激发)态/i
      ),
      check(
        "几何与跃迁",
        "Transition type",
        "吸收与发射采用何种几何？区分了垂直、绝热和 0–0 能量吗？",
        "Which geometries were used for absorption and emission? Are vertical, adiabatic and 0–0 energies distinguished?",
        /\b(?:vertical|adiabatic|0[-–]0\s+(?:energies|energy|transition)|excited.state\s+geometr\w+|Stokes\s+shift)\b|垂直激发|垂直跃迁|绝热激发|斯托克斯位移/i
      ),
      check(
        "态归属",
        "Assignment",
        "振子强度、自然跃迁轨道或跃迁密度如何支持谱峰归属？",
        "Do oscillator strengths, natural transition orbitals or transition densities support the assignment?",
        /\b(?:oscillator\s+strengths?|natural\s+transition\s+orbitals?|NTOs?|transition\s+densit\w+|transition\s+dipoles?)\b|振子强度|自然跃迁轨道|跃迁密度|跃迁偶极/i
      ),
      check(
        "谱线处理",
        "Spectral comparison",
        "比较实验时如何处理溶剂响应、展宽、平移与归一化？",
        "How were solvent response, broadening, shifts and normalization handled in comparisons?",
        /\b(?:FWHM|broadening|Gaussian\s+convolution|line\s*shape|Lorentzian|non[ -]?equilibrium\s+solvation|solvent\s+response)\b|半峰全宽|展宽|高斯卷积|溶剂响应/i
      ),
    ],
  },
  {
    id: "compchem-gcmc",
    title: "吸附与 GCMC",
    titleEn: "Adsorption and GCMC",
    detect:
      /\b(?:GCMC|grand[ -]canonical\s+(?:Monte\s+Carlo|MC)|RASPA\d?|adsorption\s+isotherms?\s+(?:were\s+)?simulated)\b|巨正则(?:系综)?蒙特卡[罗洛]|吸附等温线模拟/i,
    checks: [
      check(
        "骨架模型",
        "Host model",
        "晶体结构怎样活化、去溶剂和扩胞？骨架刚性或柔性如何处理？",
        "How was the host activated, desolvated and replicated? Was it rigid or flexible?",
        /\b(?:(?:rigid|flexible)\s+(?:framework|host)|framework\s+(?:rigidity|flexibility)|supercells?|desolvat\w+|unit\s+cells?)\b|刚性骨架|柔性骨架|超胞|脱溶剂|扩胞/i
      ),
      check(
        "主客体相互作用",
        "Host–guest interactions",
        "吸附质与骨架各用什么力场和电荷？交叉参数如何得到？",
        "Which guest and host force fields, charges and cross-interaction rules were used?",
        /\b(?:TraPPE|UFF|DREIDING|Lorentz.Berthelot|mixing\s+rules?|partial\s+charges?|REPEAT\s+charges?|DDEC\d?)\b|混合规则|部分电荷|力场参数|交叉参数/i
      ),
      check(
        "储库条件",
        "Reservoir",
        "各温度和气相组成下的压力如何换算成逸度或化学势？",
        "How were pressure and gas composition mapped to fugacity or chemical potential at each temperature?",
        /\b(?:fugacit\w+|chemical\s+potentials?|Peng.Robinson|equation\s+of\s+state|ideal[ -]gas)\b|逸度|化学势|状态方程|理想气体/i
      ),
      check(
        "试探移动",
        "Trial moves",
        "插入、删除和位移的比例与接受率是多少？平衡与生产各用了多少周期？",
        "What were the move probabilities, acceptance rates and equilibration and production cycle counts?",
        /\b(?:trial\s+moves?|insertion\s+(?:and|or)\s+deletion|swap\s+moves?|acceptance\s+rat\w+|(?:production|equilibration|Monte\s+Carlo)\s+(?:cycles?|moves?|steps?))\b|试探移动|插入和删除|接受率|平衡周期|生产周期/i
      ),
      check(
        "吸附量基准",
        "Uptake basis",
        "绝对与过量吸附如何区分？单位和质量或体积基准能直接比较吗？",
        "Is uptake absolute or excess? Are the units and mass or volume bases comparable?",
        /\b(?:(?:absolute|excess)\s+(?:uptake|adsorption|loading)|mmol\s*(?:\/\s*g|g\b)|STP|wt\s*%)|绝对吸附|过量吸附|标准状况/i
      ),
    ],
  },
  {
    id: "compchem-transition-state",
    title: "过渡态与反应路径",
    titleEn: "Transition states and reaction paths",
    detect:
      /\b(?:transition[ -]states?|first[ -]order\s+saddle|intrinsic\s+reaction\s+coordinate|nudged\s+elastic\s+band|(?:CI[ -]?)?NEB|OptTS|IRC)\b|过渡态|一阶鞍点|内禀反应坐标|弹性带法/i,
    checks: [
      check(
        "反应端点",
        "Endpoints",
        "反应物、产物与中间体的构象和电子态如何对应？",
        "Which conformations and electronic states define the reactants, products and intermediates?",
        /\b(?:reactants?|products?\s+and\s+reactants?|intermediates?|initial\s+and\s+final\s+states?|end[ -]?points?)\b|反应物|中间体|初态和终态|反应端点/i
      ),
      check(
        "搜索方法",
        "Path search",
        "初猜、图像数和收敛阈值如何确定？最高能图像是否进一步优化？",
        "How were guesses, image count and convergence chosen? Was the highest image refined?",
        /\b(?:(?:CI[ -]?)?NEB|nudged\s+elastic\s+band|dimer\s+method|OptTS|QST[23]|(?:transition.state|TS)\s+(?:optimi[sz]ation|search)|string\s+method)\b|弹性带法|过渡态优化|过渡态搜索|二聚体法/i
      ),
      check(
        "虚频振型",
        "Unstable mode",
        "若声称一阶鞍点，是否只有一个虚频且对应目标成键或断键运动？",
        "For a claimed first-order saddle, does exactly one imaginary mode follow the intended bond changes?",
        /\b(?:imaginary\s+(?:vibrational\s+)?(?:frequenc\w+|modes?)|negative\s+(?:eigenvalues?|frequenc\w+)|unstable\s+mode)\b|虚频|负本征值|负特征值/i
      ),
      check(
        "路径连接",
        "Connectivity",
        "IRC 或其他路径验证是否双向连接预期极小点？",
        "Do IRC or other checks connect the intended minima in both directions?",
        /\b(?:IRC|intrinsic\s+reaction\s+coordinate|downhill\s+(?:paths?|trajector\w+)|forward\s+and\s+reverse)\b|内禀反应坐标|双向追踪|双向跟踪/i
      ),
      check(
        "势垒基准",
        "Barrier definition",
        "势垒相对哪个参考态？电子能、零点能和温度相关自由能如何区分？",
        "What is the reference state for the barrier? Are electronic, zero-point and thermal free-energy contributions distinguished?",
        /\b(?:(?:activation|free[ -]energy|reaction)\s+(?:energies|energy|barriers?)|zero.point|ZPE|Gibbs\s+free\s+energy)\b|Δ[GEH]\s*[‡≠]|活化(?:能|自由能)|能垒|势垒|零点能/i
      ),
    ],
  },
  {
    id: "compchem-electrocatalysis",
    title: "电催化与界面电化学",
    titleEn: "Electrocatalysis & electrochemical interfaces",
    detect:
      /\b(?:electrocataly\w*|computational\s+hydrogen\s+electrode|\bCHE\b\s+model|overpotential|limiting\s+potential|constant[ -]potential|grand[ -]canonical\s+DFT|\bGC-DFT\b|\bHER\b|\bOER\b|\bORR\b|\bCO2RR\b|\bNRR\b|VASPsol|SJM\b)\b|电催化|计算氢电极|过电位|极限电位|恒电势/i,
    checks: [
      check(
        "电位模型",
        "Potential model",
        "采用计算氢电极（CHE）恒电荷模型还是恒电势/巨正则 DFT（GC-DFT）？是否考虑了电荷随反应坐标的变化？",
        "Was the Computational Hydrogen Electrode (CHE) or constant-potential / grand-canonical DFT used? Are surface-charge changes along PCET steps captured?",
        /\b(?:computational\s+hydrogen\s+electrode|\bCHE\b|constant[ -]potential|grand[ -]canonical|GC-DFT|NELECT|SJM|applied\s+potential|limiting\s+potential)\b|计算氢电极|恒电势|巨正则|极限电位|外加电势/i
      ),
      check(
        "双电层与溶剂化",
        "Interface solvation & EDL",
        "电极–电解液界面采用隐式溶剂（如 VASPsol/SCCS）、显式水层还是混合模型？双电层离子和介电常数如何设定？",
        "How was the electrode–electrolyte interface treated (implicit VASPsol/SCCS, explicit water/ions, or hybrid)? What dielectric and ionic parameters were used?",
        /\b(?:VASPsol|SCCS|electric\s+double\s+layer|\bEDL\b|explicit\s+water|water\s+bilayer|implicit\s+solv\w*|Debye\s+length|dielectric)\b|双电层|显式水|隐式溶剂|介电常数/i
      ),
      check(
        "偶极校正与电势标定",
        "Dipole & potential calibration",
        "非对称板层是否施加偶极校正？绝对真空能级如何标定到 SHE 或 RHE？",
        "Was dipole correction applied to asymmetric slabs? How was the work function calibrated to SHE or RHE?",
        /\b(?:dipole\s+correction|IDIPOL|LDIPOL|work\s+function|potential\s+of\s+zero\s+charge|\bPZC\b|\bSHE\b|\bRHE\b|vacuum\s+level)\b|偶极校正|功函数|零电荷电位|标准氢电极/i
      ),
      check(
        "热校正与气相参考",
        "Free-energy & gas references",
        "各吸附中间体是否包含 ZPE 与熵校正？对 O2、CO2 等 GGA 气相误差如何修正？",
        "Were ZPE and entropy corrections computed per intermediate? How were DFT gas-phase reference errors (e.g., O2, CO2, H2O) corrected?",
        /\b(?:zero[ -]point|ZPE|entropy|TΔS|free[ -]energy\s+diagram|O2\s+(?:reference|overbinding|triplet)|CO2\s+correction|4\.92\s*eV)\b|零点能|熵校正|自由能台阶|气相修正/i
      ),
      check(
        "动力学能垒与覆盖度",
        "PCET kinetics & coverage",
        "热力学过电位是否混同于实验起始电位？表面吸附覆盖度与质子耦合电子转移（PCET）能垒是否评估？",
        "Are thermodynamic limiting potentials distinguished from kinetic PCET barriers? Were surface coverage and lateral adsorbate interactions tested?",
        /\b(?:surface\s+coverage|adsorbate\s+coverage|\bPCET\b|proton[ -]coupled|kinetic\s+barrier|Tafel\s+slope|onset\s+potential|microkinetic)\b|覆盖度|质子耦合电子转移|动力学能垒|塔菲尔|起始电位/i
      ),
    ],
  },
  {
    id: "compchem-qmmm",
    title: "QM/MM 与生物大分子结合",
    titleEn: "QM/MM & biomolecular binding",
    detect:
      /\b(?:QM\/MM|ONIOM|quantum\s+mechanics\s*\/\s*molecular\s+mechanics|electrostatic\s+embedding|mechanical\s+embedding|MM-?PBSA|MM-?GBSA|alchemical\s+free\s+energy|link\s+atoms?)\b|量子力学\s*\/\s*分子力学|静电嵌入|结合自由能/i,
    checks: [
      check(
        "分区与边界嵌入",
        "Partition & embedding",
        "QM 区域大小是否做过收敛检验？共价边界（连接原子/LSCF）和嵌入方式（静电 vs 机械嵌入）如何处理？",
        "Was QM region size convergence tested? How were covalent boundaries (link atoms) and embedding (electrostatic vs mechanical) handled?",
        /\b(?:QM\s+region|QM\s+zone|link\s+atoms?|electrostatic\s+embedding|mechanical\s+embedding|charge\s+shift|ONIOM|QM\/MM\s+boundary)\b|QM\s*区|连接原子|静电嵌入|机械嵌入|边界/i
      ),
      check(
        "质子化与体系准备",
        "Protonation & setup",
        "晶体结构缺失片段如何补全？关键残基与配体的质子化/互变异构状态（如 His δ/ε）是否在目标 pH 下校验？",
        "How were missing residues modeled? Were protonation/tautomer states (e.g., His δ/ε, catalytic residues) assigned at the target pH?",
        /\b(?:protonation\s+state|PROPKA|pKa|tautomer|histidine|HID|HIE|HIP|missing\s+loops?|pH\s*=?\s*\d|crystallographic\s+water)\b|质子化|互变异构|组氨酸|结晶水/i
      ),
      check(
        "结合自由能方案",
        "Free-energy protocol",
        "采用炼金术微扰（FEP/TI）还是端点近似（MM-PBSA/GBSA）？若用端点法，溶质介电常数与构象熵是否处理？",
        "Was rigorous alchemical FEP/TI or an endpoint approximation (MM-PBSA/GBSA) used? If endpoint, how were solute dielectric and entropy handled?",
        /\b(?:MM-?PBSA|MM-?GBSA|FEP|free[ -]energy\s+perturbation|thermodynamic\s+integration|alchemical|solute\s+dielectric|normal[ -]mode\s+entropy|MBAR|TI\b)\b|结合自由能|热力学积分|微扰|介电常数|构象熵/i
      ),
      check(
        "采样广度与重复",
        "Sampling & snapshots",
        "结论基于单一极小化结构，还是来自多条独立轨迹或充足的 QM/MM MD 采样快照？",
        "Are energies from a single minimized geometry or averaged over multiple independent MD snapshots / QM/MM MD trajectories?",
        /\b(?:snapshots?|independent\s+(?:replicas?|runs?|trajectories)|QM\/MM\s+MD|umbrella\s+sampling|multiple\s+starting\s+structures|block\s+averag)\b|快照|独立轨迹|采样构象|重复模拟/i
      ),
      check(
        "参数化与分散/BSSE",
        "Parameterization & dispersion",
        "配体电荷与力场（RESP/AM1-BCC、GAFF/CGenFF）及 QM 层的色散修正、基组重叠误差（BSSE）是否交代？",
        "How were ligand charges/parameters (RESP/AM1-BCC, GAFF/CGenFF) assigned, and were QM dispersion and BSSE addressed?",
        /\b(?:RESP|AM1-?BCC|GAFF2?|CGenFF|dispersion|D3(?:\(BJ\))?|BSSE|counterpoise|charge\s+fitting)\b|部分电荷|力场参数|色散|基组重叠误差/i
      ),
    ],
  },
];

export const skillCatalog: SkillInfo[] = rules.map(
  ({ id, title, titleEn }) => ({
    id,
    title,
    titleEn,
  })
);

interface Passage {
  text: string;
  source: string;
  priority: number;
  topics: string[];
}

const headings = [
  {
    name: "Methods",
    re: /^(?:(?:computational|simulation|experimental|theoretical)\s+(?:details?|methods?|setup)|methods?|materials and methods|计算方法|模拟细节|计算细节)$/i,
  },
  {
    name: "Results",
    re: /^(?:results?(?: and discussion)?|结果(?:与讨论)?)$/i,
  },
  { name: "Introduction", re: /^(?:introduction|abstract|引言|摘要)$/i },
  { name: "Conclusions", re: /^(?:conclusions?|summary|结论|总结)$/i },
  { name: "References", re: /^(?:references|bibliography|参考文献)$/i },
];

/** Keep snippets literal. Reset main-paper page and bibliography state at SI. */
function passages(text: string): Passage[] {
  const result: Passage[] = [];
  let document = "Main";
  let page = "";
  let section = "";
  let lines: string[] = [];

  function flush() {
    const body = lines.join("\n");
    lines = [];
    if (!body || section === "References") return;
    const source = [document, page, section].filter(Boolean).join(" · ");
    const priority =
      (section === "Methods" ? 3 : section === "Introduction" ? -2 : 0) +
      (document === "SI" ? 1 : 0);
    for (const sentence of body.split(/(?<=[.!?;])\s+|(?<=[。；！？])/)) {
      // Overlap long table rows and poorly punctuated PDF text.
      for (let start = 0; start < sentence.length; start += 440) {
        const part = sentence.slice(start, start + 540).trim();
        if (part.length >= 2) {
          const topics = rules
            .filter(rule => findMention(part, rule.detect) >= 0)
            .map(rule => rule.id);
          result.push({ text: part, source, priority, topics });
        }
        if (start + 540 >= sentence.length) break;
      }
    }
  }

  for (const line of text.split(/\n|(?=\[Page\s+S?\d+\])/i)) {
    const trimmed = line.trim();
    const pageMark = /^\[Page\s+(S?\d+)\]/i.exec(trimmed);
    if (pageMark) {
      flush();
      page = "p. " + pageMark[1];
    }
    const rest = pageMark ? trimmed.slice(pageMark[0].length).trim() : trimmed;
    const heading = rest
      .replace(/^(?:#+\s*|\d+(?:\.\d+)*\.?\s*)/, "")
      .replace(/[：:]$/, "");
    const sectionMark = headings.find(item => item.re.test(heading));
    if (
      rest === SUPPLEMENT_MARKER ||
      /^(?:supporting information|supplementary (?:information|material)|补充材料)$/i.test(
        heading
      )
    ) {
      flush();
      if (document === "Main" || rest === SUPPLEMENT_MARKER) page = "";
      document = "SI";
      section = "";
    } else if (sectionMark) {
      flush();
      section = sectionMark.name;
    } else if (!rest) {
      flush();
    } else if (!/^\[SI File:/i.test(rest) && section !== "References") {
      lines.push(pageMark ? rest : line);
    }
  }
  flush();
  return result;
}

// Ignore obvious denials close to a term. This is a lexical filter, not a
// polarity classifier. A missing candidate should always prompt manual review.
function findMention(text: string, pattern: RegExp): number {
  let offset = 0;
  while (offset < text.length) {
    const hit = pattern.exec(text.slice(offset));
    if (!hit) break;
    const start = offset + hit.index;
    offset = start + hit[0].length;
    const contrast = /\b(?:but|however|whereas)\b|但是?|而是/i;
    const before = text
      .slice(Math.max(0, start - 55), start)
      .split(contrast)
      .pop()!;
    const after = text.slice(offset, offset + 55).split(contrast)[0];
    if (
      /(?:\b(?:no|not(?!\s+only)|without|neither|omitted|excluded|lacks?|instead of|rather than)\b|n['’]t\b|未|没有|并非|不采用|不使用|无需|缺少)[^,，:：。;；]{0,44}$/i.test(
        before
      )
    )
      continue;
    if (
      /^[^,，:：。;；]{0,32}(?:\b(?:not(?!\s+only)|never|omitted|excluded|absent|missing|unreported|unavailable)\b|n['’]t\b|未(?:报告|提供|采用|使用|进行|计算|说明)|没有|缺失)/i.test(
        after
      )
    )
      continue;
    return start;
  }
  return -1;
}

function bestPassage(
  parts: Passage[],
  id: string,
  { pattern, ...question }: Rule["checks"][number]
): ReviewCheck {
  let score = -Infinity;
  let evidence: string | null = null;
  let source: string | null = null;
  for (const part of parts) {
    const at = findMention(part.text, pattern);
    if (at < 0) continue;
    const begin = Math.max(0, Math.min(at - 80, part.text.length - 240));
    const quote = part.text.slice(begin, begin + 240).trim();
    // A mixed-method paper may report entirely different durations for GCMC and MD.
    const onTopic = part.topics.includes(id);
    if (
      !onTopic &&
      ((id === "compchem-md" && part.topics.includes("compchem-gcmc")) ||
        (id === "compchem-gcmc" && part.topics.includes("compchem-md")))
    )
      continue;
    const priority =
      part.priority +
      (/\d/.test(quote) ? 2 : 0) +
      (onTopic ? 2 : part.topics.length ? -2 : 0);
    if (priority <= score) continue;
    score = priority;
    evidence = quote;
    source = part.source;
  }
  return { ...question, evidence, source };
}

/** Auto-detect on empty selection. Manual review also works without any matches. */
export function reviewSkills(
  text: string,
  selected: string[] = []
): MethodReview[] {
  const parts = passages(text);
  const chosen = selected.length
    ? Array.from(new Set(selected)).map(id => {
        const rule = rules.find(item => item.id === id);
        if (!rule) throw new RangeError("Unknown review skill: " + id);
        return rule;
      })
    : rules.filter(rule => parts.some(part => part.topics.includes(rule.id)));

  return chosen.map(({ id, title, titleEn, checks }) => ({
    id,
    title,
    titleEn,
    checks: checks.map(rule => bestPassage(parts, id, rule)),
  }));
}
