// In a browser the page says which language it speaks, and on the server the request does. Here a test does.
let now = "en";
let loading = 0;
exports.speak = (language) => (now = language);
/** A file that reads a word while it loads would keep the language of the first person for everybody. */
exports.language = () => {
  if (loading) throw new Error("A word is read while a file loads. Look it up when it is needed.");
  return now;
};
exports.whileLoading = (load) => {
  loading++;
  try {
    return load();
  } finally {
    loading--;
  }
};
