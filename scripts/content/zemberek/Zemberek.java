// Line protocol over stdin, one answer line per request line. Run as a source file: java -cp zemberek-full.jar Zemberek.java
//   A<TAB>word                 ->  analyses, "lemma;pos;Morpheme,Morpheme" joined by "|"
//   G<TAB>lemma<TAB>Morpheme,... ->  generated surfaces joined by "|"
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.*;
import zemberek.morphology.TurkishMorphology;
import zemberek.morphology.analysis.SingleAnalysis;
import zemberek.morphology.lexicon.DictionaryItem;
import zemberek.morphology.morphotactics.Morpheme;

public class Zemberek {
  public static void main(String[] args) throws IOException {
    TurkishMorphology morphology = TurkishMorphology.createWithDefaults();
    Map<String, Morpheme> morphemes = new HashMap<>();
    for (Morpheme m : zemberek.morphology.morphotactics.TurkishMorphotactics.getAllMorphemes()) morphemes.put(m.id, m);
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
    PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
    for (String line = in.readLine(); line != null; line = in.readLine()) {
      String[] parts = line.split("\t");
      out.println(parts[0].equals("A") ? analyses(morphology, parts[1]) : generated(morphology, morphemes, parts[1], parts[2]));
    }
  }

  static String analyses(TurkishMorphology morphology, String word) {
    return StreamSupport.stream(morphology.analyze(word).spliterator(), false)
        .filter(a -> !a.isUnknown() && !a.isRuntime() && !a.containsInformalMorpheme())
        .map(a -> a.getDictionaryItem().lemma + ";" + a.getPos().shortForm + ";" + a.getMorphemes().stream().map(m -> m.id).collect(Collectors.joining(",")))
        .distinct().collect(Collectors.joining("|"));
  }

  static String generated(TurkishMorphology morphology, Map<String, Morpheme> morphemes, String lemma, String ids) {
    List<Morpheme> wanted = Stream.of(ids.split(",")).map(morphemes::get).toList();
    return morphology.getLexicon().getMatchingItems(lemma).stream()
        .flatMap(item -> morphology.getWordGenerator().generate(item, wanted).stream())
        .map(r -> r.surface).distinct().collect(Collectors.joining("|"));
  }
}
