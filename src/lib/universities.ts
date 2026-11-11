// University list for a cycle. Snapshotted onto the cycle at kick-off so that
// later ranking changes never alter a running cycle.
//
// PLACEHOLDER DATA: the authoritative list is in "Graduate Consultant scoring
// framework.xlsx", which has not been supplied yet. This seed uses the public
// Russell Group list, the four non-Russell-Group universities that make up the
// spec's "28 qualifying UK universities" (Complete University Guide top 20),
// and a partial QS global top 50. Replace from the workbook before launch.

export type University = {
  name: string;
  country: string;
  topTier: boolean;
  /** Why it is top-tier: "Russell Group", "CUG top 20", "QS top 50". Empty if not. */
  basis: string[];
  aliases?: string[];
  /** False for entries not yet verified against the official ranking. */
  verified: boolean;
};

const RG = "Russell Group";
const CUG = "CUG top 20";
const QS = "QS top 50";

const uk = (name: string, basis: string[], aliases: string[] = []): University => ({
  name,
  country: "United Kingdom",
  topTier: basis.length > 0,
  basis,
  aliases,
  verified: basis.length === 0 || basis.includes(RG),
});

const intl = (name: string, country: string, aliases: string[] = []): University => ({
  name,
  country,
  topTier: true,
  basis: [QS],
  aliases,
  verified: false,
});

export const SEED_UNIVERSITIES: University[] = [
  // Russell Group (always top-tier, whatever its ranking)
  uk("University of Birmingham", [RG]),
  uk("University of Bristol", [RG, QS]),
  uk("University of Cambridge", [RG, CUG, QS], ["Cambridge"]),
  uk("Cardiff University", [RG]),
  uk("Durham University", [RG, CUG], ["Durham"]),
  uk("University of Edinburgh", [RG, QS], ["Edinburgh"]),
  uk("University of Exeter", [RG]),
  uk("University of Glasgow", [RG]),
  uk("Imperial College London", [RG, CUG, QS], ["Imperial", "Imperial College"]),
  uk("King's College London", [RG, QS], ["KCL", "Kings College London"]),
  uk("University of Leeds", [RG]),
  uk("University of Liverpool", [RG]),
  uk("London School of Economics and Political Science", [RG, CUG, QS], ["LSE", "London School of Economics"]),
  uk("University of Manchester", [RG, QS], ["Manchester"]),
  uk("Newcastle University", [RG]),
  uk("University of Nottingham", [RG]),
  uk("University of Oxford", [RG, CUG, QS], ["Oxford"]),
  uk("Queen Mary University of London", [RG], ["QMUL", "Queen Mary"]),
  uk("Queen's University Belfast", [RG], ["QUB"]),
  uk("University of Sheffield", [RG]),
  uk("University of Southampton", [RG]),
  uk("University College London", [RG, CUG, QS], ["UCL"]),
  uk("University of Warwick", [RG, CUG], ["Warwick"]),
  uk("University of York", [RG]),
  // Non-Russell-Group UK top 20 (to verify against the workbook)
  uk("University of St Andrews", [CUG], ["St Andrews"]),
  uk("University of Bath", [CUG], ["Bath"]),
  uk("Loughborough University", [CUG], ["Loughborough"]),
  uk("Lancaster University", [CUG], ["Lancaster"]),
  // Other UK universities: on the list (so not "held for review") but not top-tier
  uk("University of Leicester", []),
  uk("University of Sussex", []),
  uk("University of Surrey", []),
  uk("University of East Anglia", [], ["UEA"]),
  uk("University of Reading", []),
  uk("University of Kent", []),
  uk("University of Strathclyde", []),
  uk("University of Aberdeen", []),
  uk("University of Dundee", []),
  uk("Heriot-Watt University", []),
  uk("Royal Holloway, University of London", [], ["Royal Holloway"]),
  uk("SOAS University of London", [], ["SOAS"]),
  uk("City, University of London", [], ["City University"]),
  uk("Birkbeck, University of London", [], ["Birkbeck"]),
  uk("University of Essex", []),
  uk("Aston University", []),
  uk("Swansea University", []),
  uk("Brunel University London", [], ["Brunel"]),
  uk("Oxford Brookes University", []),
  uk("University of Westminster", []),
  uk("Nottingham Trent University", []),
  uk("Manchester Metropolitan University", []),
  uk("University of Portsmouth", []),
  uk("University of Stirling", []),
  // QS global top 50 outside the UK: PARTIAL and UNVERIFIED
  intl("Massachusetts Institute of Technology", "United States", ["MIT"]),
  intl("Stanford University", "United States", ["Stanford"]),
  intl("Harvard University", "United States", ["Harvard"]),
  intl("California Institute of Technology", "United States", ["Caltech"]),
  intl("Princeton University", "United States", ["Princeton"]),
  intl("Yale University", "United States", ["Yale"]),
  intl("University of Chicago", "United States"),
  intl("University of Pennsylvania", "United States", ["UPenn"]),
  intl("Cornell University", "United States"),
  intl("Columbia University", "United States"),
  intl("Johns Hopkins University", "United States"),
  intl("University of California, Berkeley", "United States", ["UC Berkeley", "Berkeley"]),
  intl("University of California, Los Angeles", "United States", ["UCLA"]),
  intl("University of Michigan", "United States"),
  intl("ETH Zurich", "Switzerland", ["ETH Zürich"]),
  intl("EPFL", "Switzerland", ["École Polytechnique Fédérale de Lausanne"]),
  intl("Technical University of Munich", "Germany", ["TUM"]),
  intl("Université PSL", "France", ["PSL", "Paris Sciences et Lettres"]),
  intl("Institut Polytechnique de Paris", "France"),
  intl("National University of Singapore", "Singapore", ["NUS"]),
  intl("Nanyang Technological University", "Singapore", ["NTU"]),
  intl("The University of Hong Kong", "Hong Kong", ["HKU"]),
  intl("The Chinese University of Hong Kong", "Hong Kong", ["CUHK"]),
  intl("Peking University", "China"),
  intl("Tsinghua University", "China"),
  intl("Fudan University", "China"),
  intl("The University of Tokyo", "Japan"),
  intl("The University of Melbourne", "Australia"),
  intl("The University of Sydney", "Australia"),
  intl("UNSW Sydney", "Australia", ["University of New South Wales"]),
  intl("Australian National University", "Australia", ["ANU"]),
  intl("University of Toronto", "Canada"),
  intl("McGill University", "Canada"),
];

function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(the|university|of|college)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Find a university on the cycle's list by name or alias. Returns undefined if not listed. */
export function findUniversity(list: University[], input: string): University | undefined {
  const key = normalise(input);
  if (!key) return undefined;
  return list.find(
    (u) => normalise(u.name) === key || (u.aliases ?? []).some((a) => normalise(a) === key),
  );
}
