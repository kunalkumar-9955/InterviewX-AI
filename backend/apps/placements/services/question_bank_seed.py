"""Original company-grade aptitude, C/CS technical MCQ, subjective logic, and multi-language DSA questions."""

from __future__ import annotations

APTITUDE_ADDITIONS: list[dict] = [
    # --- Quantitative Aptitude ---
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "quantitative",
        "subject": "Quantitative Aptitude",
        "topic": "Speed, Time & Distance",
        "difficulty": "medium",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "Two campus shuttles leave terminals 180 km apart at the same time traveling toward "
            "each other at 40 km/h and 50 km/h. After how many hours do they meet?"
        ),
        "options": [
            {"key": "A", "label": "1.5 hours"},
            {"key": "B", "label": "2.0 hours"},
            {"key": "C", "label": "2.25 hours"},
            {"key": "D", "label": "2.5 hours"},
        ],
        "correct_answer": {"key": "B"},
        "explanation": "Relative speed = 40 + 50 = 90 km/h. Meeting time = 180 / 90 = 2.0 hours.",
    },
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "quantitative",
        "subject": "Quantitative Aptitude",
        "topic": "Percentages & Profit Margin",
        "difficulty": "medium",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "A cloud compute plan is marked up by 25% above baseline cost and then discounted by "
            "20% for annual billing. What is the net percentage change compared to baseline cost?"
        ),
        "options": [
            {"key": "A", "label": "5% increase"},
            {"key": "B", "label": "0% (no change)"},
            {"key": "C", "label": "4% decrease"},
            {"key": "D", "label": "5% decrease"},
        ],
        "correct_answer": {"key": "B"},
        "explanation": "1.25 * 0.80 = 1.00, resulting in 0% net change.",
    },
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "quantitative",
        "subject": "Quantitative Aptitude",
        "topic": "Probability",
        "difficulty": "hard",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "A test suite picks 2 servers at random without replacement from a pool of 4 healthy "
            "and 2 degraded servers. What is the probability that BOTH picked servers are healthy?"
        ),
        "options": [
            {"key": "A", "label": "2/5"},
            {"key": "B", "label": "4/9"},
            {"key": "C", "label": "1/3"},
            {"key": "D", "label": "3/5"},
        ],
        "correct_answer": {"key": "A"},
        "explanation": "C(4,2) / C(6,2) = 6 / 15 = 2/5.",
    },
    # --- Analytical Reasoning ---
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "analytical_reasoning",
        "subject": "Analytical Reasoning",
        "topic": "Data Sufficiency",
        "difficulty": "medium",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "Is integer N divisible by 6? Statement I: N is divisible by 3. "
            "Statement II: N + 1 is an odd integer."
        ),
        "options": [
            {"key": "A", "label": "Statement I alone is sufficient."},
            {"key": "B", "label": "Statement II alone is sufficient."},
            {"key": "C", "label": "Both statements together are necessary and sufficient."},
            {"key": "D", "label": "Even both statements together are insufficient."},
        ],
        "correct_answer": {"key": "C"},
        "explanation": (
            "Statement II implies N is even (divisible by 2). Combined with Statement I "
            "(divisible by 3), N is divisible by 6."
        ),
    },
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "analytical_reasoning",
        "subject": "Analytical Reasoning",
        "topic": "Constraint Ordering",
        "difficulty": "hard",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "Five microservices A, B, C, D, E deploy in order 1..5. B deploys earlier than D. "
            "C deploys immediately after E. A cannot deploy 1st or 5th. If E is 1st, which service MUST deploy 5th?"
        ),
        "options": [
            {"key": "A", "label": "A"},
            {"key": "B", "label": "B"},
            {"key": "C", "label": "D"},
            {"key": "D", "label": "Cannot be determined"},
        ],
        "correct_answer": {"key": "C"},
        "explanation": (
            "E is 1st so C is 2nd. Remaining positions are 3, 4, 5 for {A, B, D}. Since A != 5 and "
            "B precedes D, D must be 5th (either B-A-D or A-B-D)."
        ),
    },
    # --- Data Interpretation ---
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "data_interpretation",
        "subject": "Data Interpretation",
        "topic": "Throughput & Error Rate Table",
        "difficulty": "medium",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "Q1 API calls = 400k (2% errors), Q2 API calls = 500k (1.6% errors). By what number did "
            "failed API calls change from Q1 to Q2?"
        ),
        "options": [
            {"key": "A", "label": "Decreased by 1,000"},
            {"key": "B", "label": "Increased by 1,000"},
            {"key": "C", "label": "No change (8,000 in both quarters)"},
            {"key": "D", "label": "Increased by 2,000"},
        ],
        "correct_answer": {"key": "C"},
        "explanation": "Q1 errors = 400,000 * 0.02 = 8,000. Q2 errors = 500,000 * 0.016 = 8,000.",
    },
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "data_interpretation",
        "subject": "Data Interpretation",
        "topic": "Weighted Latency Averages",
        "difficulty": "hard",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "Region North handles 60% of requests at 30 ms average latency and Region South handles "
            "the remaining 40% at 55 ms average latency. What is the overall weighted latency?"
        ),
        "options": [
            {"key": "A", "label": "38 ms"},
            {"key": "B", "label": "40 ms"},
            {"key": "C", "label": "42.5 ms"},
            {"key": "D", "label": "45 ms"},
        ],
        "correct_answer": {"key": "B"},
        "explanation": "0.6 * 30 + 0.4 * 55 = 18 + 22 = 40 ms.",
    },
    # --- Logical Reasoning ---
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "logical_reasoning",
        "subject": "Logical Reasoning",
        "topic": "Binary & Coded Pattern",
        "difficulty": "medium",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "In a build code, 'STACK' is shifted +1 letter forward per character to 'TUBDL'. How is "
            "'QUEUE' encoded using the same rule?"
        ),
        "options": [
            {"key": "A", "label": "RVFVF"},
            {"key": "B", "label": "RVFVE"},
            {"key": "C", "label": "QVFVF"},
            {"key": "D", "label": "RUFVF"},
        ],
        "correct_answer": {"key": "A"},
        "explanation": "Q->R, U->V, E->F, U->V, E->F gives RVFVF.",
    },
    # --- Verbal Ability ---
    {
        "assessment_kind": "aptitude",
        "question_format": "mcq",
        "category": "verbal",
        "subject": "Verbal Ability",
        "topic": "Technical Reading Inference",
        "difficulty": "medium",
        "role_tags": ["all"],
        "marks": 10.0,
        "prompt": (
            "'Although horizontal read replicas doubled throughput, stale-read alerts triggered "
            "whenever write lag exceeded 200 ms.' Which statement is directly supported?"
        ),
        "options": [
            {"key": "A", "label": "Read replicas caused stale alerts even at zero replication lag."},
            {"key": "B", "label": "Higher read throughput alone did not eliminate replication-lag trade-offs."},
            {"key": "C", "label": "Removing replicas permanently solves high write latency."},
            {"key": "D", "label": "Write operations were completely blocked by read replicas."},
        ],
        "correct_answer": {"key": "B"},
        "explanation": "Throughput doubled, yet replication lag above 200 ms still introduced stale reads.",
    },
]

TECHNICAL_ADDITIONS: list[dict] = [
    # --- C Output Tracing (Josh Technology Group / Systems / IT Campus style) ---
    {
        "assessment_kind": "technical",
        "question_format": "code_output",
        "category": "c_output",
        "subject": "C Output Tracing",
        "topic": "Static Storage Duration in C",
        "difficulty": "medium",
        "role_tags": ["all", "Software Engineer", "Software Development Engineer (SDE)"],
        "marks": 10.0,
        "prompt": "What output does this C function print across three calls?",
        "code_snippet": (
            "int nextVal(void) {\n"
            "    static int x = 2;\n"
            "    x += 3;\n"
            "    return x;\n"
            "}\n"
            "// Prints nextVal(), nextVal(), nextVal()"
        ),
        "options": [
            {"key": "A", "label": "5 5 5"},
            {"key": "B", "label": "2 5 8"},
            {"key": "C", "label": "5 8 11"},
            {"key": "D", "label": "3 6 9"},
        ],
        "correct_answer": {"key": "C"},
        "explanation": "A static local variable initializes once to 2 and persists across calls: 5, 8, 11.",
    },
    {
        "assessment_kind": "technical",
        "question_format": "code_output",
        "category": "c_output",
        "subject": "C Output Tracing",
        "topic": "Pointers & Array Decay",
        "difficulty": "medium",
        "role_tags": ["all", "Software Engineer", "Software Development Engineer (SDE)"],
        "marks": 10.0,
        "prompt": "Assuming int is 4 bytes, what does printing `arr[2]` and `*(ptr + 1)` produce?",
        "code_snippet": (
            "int arr[] = {10, 20, 30, 40};\n"
            "int *ptr = arr + 1;\n"
            "printf(\"%d %d\", arr[2], *(ptr + 2));"
        ),
        "options": [
            {"key": "A", "label": "20 30"},
            {"key": "B", "label": "30 40"},
            {"key": "C", "label": "30 30"},
            {"key": "D", "label": "20 40"},
        ],
        "correct_answer": {"key": "B"},
        "explanation": "ptr points to arr[1] (20); *(ptr + 2) reads arr[3] (40). arr[2] is 30.",
    },
    {
        "assessment_kind": "technical",
        "question_format": "code_output",
        "category": "c_output",
        "subject": "C Output Tracing",
        "topic": "Recursion Trace Order",
        "difficulty": "medium",
        "role_tags": ["all", "Software Engineer", "Software Development Engineer (SDE)"],
        "marks": 10.0,
        "prompt": "What output is printed when calling `trace(3)`?",
        "code_snippet": (
            "void trace(int n) {\n"
            "    if (n <= 0) return;\n"
            "    printf(\"%d \", n);\n"
            "    trace(n - 2);\n"
            "    printf(\"%d \", n);\n"
            "}"
        ),
        "options": [
            {"key": "A", "label": "3 1 1 3"},
            {"key": "B", "label": "3 1 3 1"},
            {"key": "C", "label": "1 3 3 1"},
            {"key": "D", "label": "3 2 1 1 2 3"},
        ],
        "correct_answer": {"key": "A"},
        "explanation": "trace(3) prints 3 -> calls trace(1) prints 1, trace(-1) returns, prints 1 -> prints 3.",
    },
    {
        "assessment_kind": "technical",
        "question_format": "code_output",
        "category": "c_output",
        "subject": "C Output Tracing",
        "topic": "Bitwise & Operator Precedence",
        "difficulty": "hard",
        "role_tags": ["all", "Software Development Engineer (SDE)", "Backend Developer"],
        "marks": 10.0,
        "prompt": "What is the printed result of the bitwise expression below?",
        "code_snippet": (
            "int a = 6, b = 3;\n"
            "printf(\"%d\", (a ^ b) << 1);"
        ),
        "options": [
            {"key": "A", "label": "5"},
            {"key": "B", "label": "10"},
            {"key": "C", "label": "12"},
            {"key": "D", "label": "14"},
        ],
        "correct_answer": {"key": "B"},
        "explanation": "6 (0110) ^ 3 (0011) = 5 (0101). Left-shifting 5 by 1 yields 10.",
    },
    # --- Core CS Fundamentals ---
    {
        "assessment_kind": "technical",
        "question_format": "mcq",
        "category": "cs_fundamentals",
        "subject": "Operating Systems",
        "topic": "Deadlock Coffman Conditions",
        "difficulty": "medium",
        "role_tags": ["all", "Software Development Engineer (SDE)", "Backend Developer"],
        "marks": 10.0,
        "prompt": "Which four conditions must hold simultaneously for a resource deadlock to occur?",
        "options": [
            {"key": "A", "label": "Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait"},
            {"key": "B", "label": "Starvation, Context Switching, Hold and Wait, Paging"},
            {"key": "C", "label": "Mutex Lock, Round Robin, Circular Wait, Virtual Memory"},
            {"key": "D", "label": "Preemption, Shared Locks, Race Condition, Semaphores"},
        ],
        "correct_answer": {"key": "A"},
        "explanation": "The Coffman conditions are Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait.",
    },
    {
        "assessment_kind": "technical",
        "question_format": "mcq",
        "category": "cs_fundamentals",
        "subject": "DBMS & Transactions",
        "topic": "Indexing & B+ Trees",
        "difficulty": "medium",
        "role_tags": ["all", "Backend Developer", "Software Development Engineer (SDE)"],
        "marks": 10.0,
        "prompt": "Why do relational databases favor B+ Trees over standard hash indexes for general primary queries?",
        "options": [
            {"key": "A", "label": "B+ Trees support range scans and sorted traversal cleanly while balancing disk page reads."},
            {"key": "B", "label": "B+ Trees prevent SQL syntax errors at parse time."},
            {"key": "C", "label": "B+ Trees eliminate the need for primary keys or foreign keys."},
            {"key": "D", "label": "B+ Trees achieve O(1) worst-case insertion without disk writes."},
        ],
        "correct_answer": {"key": "A"},
        "explanation": "Linked leaf nodes in B+ Trees handle BETWEEN/<=/ORDER BY range queries cleanly in O(log N).",
    },
    # --- JTG-Style Written / Subjective Logic & Pseudo-Code ---
    {
        "assessment_kind": "technical",
        "question_format": "short_answer",
        "category": "subjective_logic",
        "subject": "Subjective Logic & Pseudo-Code",
        "topic": "Linked List Cycle Entry",
        "difficulty": "medium",
        "role_tags": ["all", "Software Development Engineer (SDE)"],
        "marks": 15.0,
        "prompt": (
            "Describe step-by-step logic (or clean pseudo-code) to detect whether a singly linked "
            "list has a cycle AND find the exact node where the cycle starts using O(1) extra space. "
            "Include empty-list and single-node edge cases."
        ),
        "options": [],
        "correct_answer": {
            "expected_concepts": ["slow", "fast", "head", "null", "meet"],
            "reference": (
                "Check head == null or head.next == null -> return null. Move slow by 1 and fast by 2 "
                "until slow == fast (or fast reaches null -> no cycle). Reset one pointer to head and "
                "advance both by 1; the node where they meet again is the cycle start."
            ),
        },
        "explanation": "Floyd's tortoise-and-hare algorithm detects cycles in O(N) time and O(1) auxiliary space.",
    },
    {
        "assessment_kind": "technical",
        "question_format": "short_answer",
        "category": "subjective_logic",
        "subject": "Subjective Logic & Pseudo-Code",
        "topic": "Lowest Common Ancestor in Binary Tree",
        "difficulty": "medium",
        "role_tags": ["all", "Software Development Engineer (SDE)"],
        "marks": 15.0,
        "prompt": (
            "Write step-by-step recursive logic to find the Lowest Common Ancestor (LCA) of nodes "
            "`p` and `q` in a general binary tree (not a BST), explaining base cases and edge cases."
        ),
        "options": [],
        "correct_answer": {
            "expected_concepts": ["root", "left", "right", "null", "return"],
            "reference": (
                "Base case: if root is null or root equals p or q, return root. Recurse on root.left "
                "and root.right. If both sides return non-null nodes, root is the LCA; otherwise return "
                "whichever non-null subtree result was found."
            ),
        },
        "explanation": "Post-order DFS evaluates left/right subtrees in O(N) time and O(H) recursion stack.",
    },
]

UPGRADED_CODING_PROBLEMS: list[dict] = [
    {
        "assessment_kind": "coding",
        "question_format": "coding_problem",
        "category": "coding",
        "subject": "Data Structures and Algorithms",
        "topic": "Sliding Window / Hash Map",
        "difficulty": "medium",
        "role_tags": [
            "Software Engineer (Coding Track)",
            "Software Engineer",
            "Backend Developer",
            "Software Development Engineer (SDE)",
            "Frontend & Full-Stack Trainee",
        ],
        "marks": 50.0,
        "prompt": (
            "First Unique Log Event Index: Given a string `s` of lowercase English letters, "
            "print the 0-based index of the first non-repeating character, or `-1` if none exists."
        ),
        "code_snippet": (
            "import sys\n\n"
            "def first_unique_char(s: str) -> int:\n"
            "    # Write your solution here\n"
            "    return -1\n\n"
            "if __name__ == '__main__':\n"
            "    s = sys.stdin.read().strip()\n"
            "    print(first_unique_char(s))\n"
        ),
        "options": [],
        "correct_answer": {"reference_complexity": "O(N) time, O(1) alphabet space"},
        "coding_spec": {
            "languages": ["c", "cpp", "java", "python", "javascript"],
            "time_limit_ms": 2000,
            "memory_limit_mb": 256,
            "input_format": "Single line containing string s.",
            "output_format": "Single integer: 0-based index or -1.",
            "constraints": ["1 <= len(s) <= 10^5", "s consists of lowercase English letters"],
            "examples": [
                {
                    "input": "interviewx",
                    "output": "1",
                    "explanation": "'i' repeats later, while 'n' appears once at index 1.",
                },
                {"input": "aabb", "output": "-1", "explanation": "Every character appears more than once."},
            ],
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n#include <string.h>\n\n"
                    "int main(void) {\n"
                    "    static char s[100005];\n"
                    "    if (scanf(\"%100004s\", s) != 1) return 0;\n"
                    "    int freq[26] = {0};\n"
                    "    // Write your solution here\n"
                    "    printf(\"-1\\n\");\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n#include <string>\nusing namespace std;\n\n"
                    "int firstUniqueChar(const string& s) {\n"
                    "    // Write your solution here\n"
                    "    return -1;\n"
                    "}\n\n"
                    "int main() {\n"
                    "    string s;\n"
                    "    if (cin >> s) cout << firstUniqueChar(s) << \"\\n\";\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n\n"
                    "public class Main {\n"
                    "    public static int firstUniqueChar(String s) {\n"
                    "        // Write your solution here\n"
                    "        return -1;\n"
                    "    }\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        if (sc.hasNext()) System.out.println(firstUniqueChar(sc.next()));\n"
                    "    }\n"
                    "}\n"
                ),
                "python": (
                    "import sys\n\n"
                    "def first_unique_char(s: str) -> int:\n"
                    "    # Write your solution here\n"
                    "    return -1\n\n"
                    "if __name__ == '__main__':\n"
                    "    data = sys.stdin.read().strip()\n"
                    "    if data:\n"
                    "        print(first_unique_char(data))\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const s = fs.readFileSync(0, 'utf8').trim();\n\n"
                    "function firstUniqueChar(str) {\n"
                    "  // Write your solution here\n"
                    "  return -1;\n"
                    "}\n\n"
                    "console.log(firstUniqueChar(s));\n"
                ),
            },
            "visible_test_cases": [
                {"input": "interviewx", "expected_output": "1"},
                {"input": "aabb", "expected_output": "-1"},
            ],
            "hidden_test_cases": [
                {"input": "z", "expected_output": "0"},
                {"input": "abcabcddz", "expected_output": "8"},
            ],
        },
        "explanation": "Count character frequencies in pass 1, then scan for the first character with frequency == 1.",
    },
    {
        "assessment_kind": "coding",
        "question_format": "coding_problem",
        "category": "coding",
        "subject": "Data Structures and Algorithms",
        "topic": "Array Pairs / Two Sum",
        "difficulty": "easy",
        "role_tags": [
            "Software Engineer (Coding Track)",
            "Software Engineer",
            "Backend Developer",
            "Software Development Engineer (SDE)",
            "Frontend & Full-Stack Trainee",
        ],
        "marks": 50.0,
        "prompt": (
            "Pair Latency Budget: Given N integers followed by a target sum, print the 0-based "
            "indices `i j` (`i < j`) of two elements whose values sum to `target`."
        ),
        "code_snippet": (
            "import sys\n\n"
            "def two_sum(nums: list[int], target: int) -> tuple[int, int]:\n"
            "    # Write your solution here\n"
            "    return (0, 1)\n\n"
            "if __name__ == '__main__':\n"
            "    tokens = list(map(int, sys.stdin.read().split()))\n"
            "    n = tokens[0]\n"
            "    nums, target = tokens[1:1 + n], tokens[1 + n]\n"
            "    i, j = two_sum(nums, target)\n"
            "    print(f'{i} {j}')\n"
        ),
        "options": [],
        "correct_answer": {"reference_complexity": "O(N) time, O(N) hash map space"},
        "coding_spec": {
            "languages": ["c", "cpp", "java", "python", "javascript"],
            "time_limit_ms": 2000,
            "memory_limit_mb": 256,
            "input_format": "First integer N, then N space-separated integers, then integer target.",
            "output_format": "Two space-separated 0-based indices i j (i < j).",
            "constraints": ["2 <= N <= 10^4", "Exactly one valid pair exists"],
            "examples": [{"input": "4\n2 7 11 15\n9", "output": "0 1", "explanation": "nums[0] + nums[1] = 2 + 7 = 9."}],
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n\n"
                    "int main(void) {\n"
                    "    int n; if (scanf(\"%d\", &n) != 1) return 0;\n"
                    "    int nums[10005];\n"
                    "    for (int i = 0; i < n; i++) scanf(\"%d\", &nums[i]);\n"
                    "    int target; scanf(\"%d\", &target);\n"
                    "    // Print i j\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n#include <unordered_map>\n#include <vector>\nusing namespace std;\n\n"
                    "int main() {\n"
                    "    int n; if (!(cin >> n)) return 0;\n"
                    "    vector<int> nums(n);\n"
                    "    for (int& x : nums) cin >> x;\n"
                    "    int target; cin >> target;\n"
                    "    // Write your solution here\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n\n"
                    "public class Main {\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        if (!sc.hasNextInt()) return;\n"
                    "        int n = sc.nextInt();\n"
                    "        int[] nums = new int[n];\n"
                    "        for (int i = 0; i < n; i++) nums[i] = sc.nextInt();\n"
                    "        int target = sc.nextInt();\n"
                    "        // Print i + \" \" + j\n"
                    "    }\n"
                    "}\n"
                ),
                "python": (
                    "import sys\n\n"
                    "def two_sum(nums: list[int], target: int) -> tuple[int, int]:\n"
                    "    # Write your solution here\n"
                    "    return (0, 1)\n\n"
                    "if __name__ == '__main__':\n"
                    "    tokens = list(map(int, sys.stdin.read().split()))\n"
                    "    if tokens:\n"
                    "        n = tokens[0]\n"
                    "        i, j = two_sum(tokens[1:1 + n], tokens[1 + n])\n"
                    "        print(f'{i} {j}')\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\n"
                    "const n = tokens[0];\n"
                    "const nums = tokens.slice(1, 1 + n);\n"
                    "const target = tokens[1 + n];\n"
                    "// Print `${i} ${j}`\n"
                ),
            },
            "visible_test_cases": [
                {"input": "4\n2 7 11 15\n9", "expected_output": "0 1"},
            ],
            "hidden_test_cases": [
                {"input": "2\n3 3\n6", "expected_output": "0 1"},
                {"input": "4\n1 5 9 14\n14", "expected_output": "1 2"},
            ],
        },
        "explanation": "Store seen values and indices in a hash map; check `target - num` in O(1) average time.",
    },
    {
        "assessment_kind": "coding",
        "question_format": "coding_problem",
        "category": "coding",
        "subject": "Data Structures and Algorithms",
        "topic": "Arrays / Suffix Maximum",
        "difficulty": "medium",
        "role_tags": [
            "Software Development Engineer (SDE)",
            "Software Engineer (Coding Track)",
            "Software Engineer",
        ],
        "marks": 50.0,
        "prompt": (
            "Replace With Greatest Right Leader: Given an integer array `arr`, replace every "
            "element with the greatest element among elements strictly to its right, and replace "
            "the last element with `-1`."
        ),
        "code_snippet": (
            "import sys\n\n"
            "def replace_elements(arr: list[int]) -> list[int]:\n"
            "    # Write your O(N) solution scanning from right to left\n"
            "    return arr\n\n"
            "if __name__ == '__main__':\n"
            "    tokens = list(map(int, sys.stdin.read().split()))\n"
            "    if tokens:\n"
            "        n = tokens[0]\n"
            "        res = replace_elements(tokens[1:1 + n])\n"
            "        print(' '.join(map(str, res)))\n"
        ),
        "options": [],
        "correct_answer": {"reference_complexity": "O(N) time, O(1) extra space"},
        "coding_spec": {
            "languages": ["c", "cpp", "java", "python", "javascript"],
            "time_limit_ms": 2000,
            "memory_limit_mb": 256,
            "input_format": "First line integer N; second line N space-separated integers.",
            "output_format": "N space-separated integers representing the updated array.",
            "constraints": ["1 <= N <= 10^5", "-10^6 <= arr[i] <= 10^6"],
            "examples": [
                {
                    "input": "6\n17 18 5 4 6 1",
                    "output": "18 6 6 6 1 -1",
                    "explanation": "Greatest right of 17 is 18; of 18, 5, 4 is 6; of 6 is 1; last becomes -1.",
                },
                {"input": "1\n400", "output": "-1"},
            ],
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n\n"
                    "int main(void) {\n"
                    "    int n; if (scanf(\"%d\", &n) != 1) return 0;\n"
                    "    int a[100005];\n"
                    "    for (int i = 0; i < n; i++) scanf(\"%d\", &a[i]);\n"
                    "    // Update in-place from right to left\n"
                    "    for (int i = 0; i < n; i++) printf(\"%d%s\", a[i], i + 1 == n ? \"\\n\" : \" \");\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n#include <vector>\nusing namespace std;\n\n"
                    "int main() {\n"
                    "    int n; if (!(cin >> n)) return 0;\n"
                    "    vector<int> a(n);\n"
                    "    for (int& x : a) cin >> x;\n"
                    "    // Write your right-to-left suffix max scan\n"
                    "    for (int i = 0; i < n; i++) cout << a[i] << (i + 1 == n ? '\\n' : ' ');\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n\n"
                    "public class Main {\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        if (!sc.hasNextInt()) return;\n"
                    "        int n = sc.nextInt();\n"
                    "        int[] a = new int[n];\n"
                    "        for (int i = 0; i < n; i++) a[i] = sc.nextInt();\n"
                    "        // Update in-place from right to left\n"
                    "    }\n"
                    "}\n"
                ),
                "python": (
                    "import sys\n\n"
                    "def replace_elements(arr: list[int]) -> list[int]:\n"
                    "    # Write your O(N) solution scanning from right to left\n"
                    "    return arr\n\n"
                    "if __name__ == '__main__':\n"
                    "    tokens = list(map(int, sys.stdin.read().split()))\n"
                    "    if tokens:\n"
                    "        n = tokens[0]\n"
                    "        print(' '.join(map(str, replace_elements(tokens[1:1 + n]))))\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\n"
                    "const n = tokens[0];\n"
                    "const arr = tokens.slice(1, 1 + n);\n"
                    "// Update arr and print console.log(arr.join(' '))\n"
                ),
            },
            "visible_test_cases": [
                {"input": "6\n17 18 5 4 6 1", "expected_output": "18 6 6 6 1 -1"},
                {"input": "1\n400", "expected_output": "-1"},
            ],
            "hidden_test_cases": [
                {"input": "4\n-5 -2 -9 -3", "expected_output": "-2 -3 -3 -1"},
            ],
        },
        "explanation": "Maintain `right_max = -1` while iterating from index `n-1` down to `0`.",
    },
    {
        "assessment_kind": "coding",
        "question_format": "coding_problem",
        "category": "coding",
        "subject": "Data Structures and Algorithms",
        "topic": "Stacks / Balanced Brackets",
        "difficulty": "easy",
        "role_tags": [
            "Software Development Engineer (SDE)",
            "Frontend & Full-Stack Trainee",
            "Software Engineer (Coding Track)",
        ],
        "marks": 50.0,
        "prompt": (
            "Balanced Configuration Brackets: Given a string `s` containing only `()[]{}`, print "
            "`true` if brackets close in valid nested order, otherwise `false`."
        ),
        "code_snippet": (
            "import sys\n\n"
            "def is_valid(s: str) -> bool:\n"
            "    # Write stack validation\n"
            "    return False\n\n"
            "if __name__ == '__main__':\n"
            "    s = sys.stdin.read().strip()\n"
            "    print('true' if is_valid(s) else 'false')\n"
        ),
        "options": [],
        "correct_answer": {"reference_complexity": "O(N) time, O(N) stack space"},
        "coding_spec": {
            "languages": ["c", "cpp", "java", "python", "javascript"],
            "time_limit_ms": 2000,
            "memory_limit_mb": 256,
            "input_format": "Single string s of bracket characters.",
            "output_format": "'true' or 'false'.",
            "constraints": ["1 <= len(s) <= 10^4"],
            "examples": [
                {"input": "{[()]}", "output": "true"},
                {"input": "([)]", "output": "false"},
            ],
            "starter_code": {
                "c": (
                    "#include <stdio.h>\n#include <string.h>\n\n"
                    "int main(void) {\n"
                    "    static char s[10005];\n"
                    "    if (scanf(\"%10004s\", s) != 1) return 0;\n"
                    "    // Print true or false\n"
                    "    printf(\"false\\n\");\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "cpp": (
                    "#include <iostream>\n#include <stack>\n#include <string>\nusing namespace std;\n\n"
                    "int main() {\n"
                    "    string s; if (!(cin >> s)) return 0;\n"
                    "    // Print \"true\" or \"false\"\n"
                    "    cout << \"false\\n\";\n"
                    "    return 0;\n"
                    "}\n"
                ),
                "java": (
                    "import java.util.*;\n\n"
                    "public class Main {\n"
                    "    public static void main(String[] args) {\n"
                    "        Scanner sc = new Scanner(System.in);\n"
                    "        if (!sc.hasNext()) return;\n"
                    "        String s = sc.next();\n"
                    "        System.out.println(\"false\");\n"
                    "    }\n"
                    "}\n"
                ),
                "python": (
                    "import sys\n\n"
                    "def is_valid(s: str) -> bool:\n"
                    "    # Write stack validation\n"
                    "    return False\n\n"
                    "if __name__ == '__main__':\n"
                    "    s = sys.stdin.read().strip()\n"
                    "    print('true' if is_valid(s) else 'false')\n"
                ),
                "javascript": (
                    "const fs = require('fs');\n"
                    "const s = fs.readFileSync(0, 'utf8').trim();\n"
                    "console.log('false');\n"
                ),
            },
            "visible_test_cases": [
                {"input": "{[()]}", "expected_output": "true"},
                {"input": "([)]", "expected_output": "false"},
            ],
            "hidden_test_cases": [
                {"input": "(((", "expected_output": "false"},
                {"input": "()[]{}", "expected_output": "true"},
            ],
        },
        "explanation": "Push opening brackets onto a stack and verify matching types on each closing bracket.",
    },
]
