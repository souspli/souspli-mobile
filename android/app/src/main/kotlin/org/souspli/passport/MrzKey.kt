package org.souspli.passport

/**
 * The three things printed on a passport that unlock its chip: the document number and the
 * dates of birth and expiry. From the NFC ID tools' reader.
 *
 * Sensitive: [toString] is masked so that it cannot reach a log.
 */
class MrzKey private constructor(
    /** Upper case, padded with `<` to 9 characters as the passport prints it. */
    val documentNumber: String,
    /** YYMMDD */
    val dateOfBirth: String,
    /** YYMMDD */
    val dateOfExpiry: String,
) {
    override fun toString() = "MrzKey(***)"

    companion object {
        private const val MAX_DOCUMENT_NUMBER = 9

        /** The key, or a sentence saying what is wrong with what was typed. Spaces are ignored. */
        fun parse(documentNumber: String, dateOfBirth: String, dateOfExpiry: String): Result<MrzKey> {
            val doc = documentNumber.filterNot { it.isWhitespace() }.uppercase()
            val dob = dateOfBirth.filterNot { it.isWhitespace() }
            val exp = dateOfExpiry.filterNot { it.isWhitespace() }
            val wrong =
                when {
                    doc.isEmpty() -> "The document number is missing."
                    doc.length > MAX_DOCUMENT_NUMBER -> "The document number has at most 9 characters."
                    !doc.all { it in 'A'..'Z' || it in '0'..'9' || it == '<' } -> "The document number has letters and digits only."
                    !isDate(dob) -> "The date of birth is not a date."
                    !isDate(exp) -> "The date of expiry is not a date."
                    else -> null
                }
            if (wrong != null) return Result.failure(IllegalArgumentException(wrong))
            return Result.success(MrzKey(doc.padEnd(MAX_DOCUMENT_NUMBER, '<'), dob, exp))
        }

        /** YYMMDD with a real month and a day that month has (29 February allowed). */
        private fun isDate(value: String): Boolean {
            if (value.length != 6 || !value.all { it.isDigit() }) return false
            val month = value.substring(2, 4).toInt()
            val day = value.substring(4, 6).toInt()
            if (month !in 1..12) return false
            val most =
                when (month) {
                    2 -> 29
                    4, 6, 9, 11 -> 30
                    else -> 31
                }
            return day in 1..most
        }
    }
}
