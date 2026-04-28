import jieba
import numpy as np
from collections import Counter
import math

class SimilarityCalculator:
    def __init__(self, word2vec_model=None):
        self.model = word2vec_model
        self.stop_words = set(['的', '了', '是', '在', '有', '和', '与', '或', '这', '那', '我', '你', '他', '她', '它'])
    
    def _preprocess_text(self, text):
        words = jieba.lcut(text)
        words = [w for w in words if w.strip() and w not in self.stop_words and len(w) > 1]
        return words
    
    def _get_sentence_vector(self, words):
        if not self.model or not words:
            return None
        
        vectors = []
        for word in words:
            if word in self.model.wv:
                vectors.append(self.model.wv[word])
        
        if not vectors:
            return None
        
        return np.mean(vectors, axis=0)
    
    def cosine_similarity(self, vec1, vec2):
        if vec1 is None or vec2 is None:
            return 0.0
        
        dot_product = np.dot(vec1, vec2)
        norm1 = np.linalg.norm(vec1)
        norm2 = np.linalg.norm(vec2)
        
        if norm1 == 0 or norm2 == 0:
            return 0.0
        
        result = dot_product / (norm1 * norm2)
        return float(result)
    
    def calculate_word2vec_similarity(self, sentence1, sentence2):
        words1 = self._preprocess_text(sentence1)
        words2 = self._preprocess_text(sentence2)
        
        vec1 = self._get_sentence_vector(words1)
        vec2 = self._get_sentence_vector(words2)
        
        return self.cosine_similarity(vec1, vec2)
    
    def calculate_jaccard_similarity(self, sentence1, sentence2):
        words1 = set(self._preprocess_text(sentence1))
        words2 = set(self._preprocess_text(sentence2))
        
        if not words1 or not words2:
            return 0.0
        
        intersection = words1.intersection(words2)
        union = words1.union(words2)
        
        return float(len(intersection) / len(union))
    
    def calculate_tfidf_similarity(self, sentence1, sentence2):
        words1 = self._preprocess_text(sentence1)
        words2 = self._preprocess_text(sentence2)
        
        if not words1 or not words2:
            return 0.0
        
        all_words = set(words1 + words2)
        
        def get_tfidf_vector(words, all_words):
            word_counts = Counter(words)
            total_words = len(words)
            vector = []
            
            for word in all_words:
                tf = word_counts.get(word, 0) / total_words if total_words > 0 else 0
                idf = 1.0
                vector.append(float(tf * idf))
            
            return vector
        
        vec1 = get_tfidf_vector(words1, all_words)
        vec2 = get_tfidf_vector(words2, all_words)
        
        def simple_cosine(v1, v2):
            if not v1 or not v2:
                return 0.0
            
            dot = sum(a * b for a, b in zip(v1, v2))
            norm1 = math.sqrt(sum(a * a for a in v1))
            norm2 = math.sqrt(sum(a * a for a in v2))
            
            if norm1 == 0 or norm2 == 0:
                return 0.0
            
            return dot / (norm1 * norm2)
        
        return float(simple_cosine(vec1, vec2))
    
    def calculate_combined_similarity(self, sentence1, sentence2):
        jaccard = self.calculate_jaccard_similarity(sentence1, sentence2)
        tfidf = self.calculate_tfidf_similarity(sentence1, sentence2)
        
        if self.model:
            word2vec = self.calculate_word2vec_similarity(sentence1, sentence2)
            combined = 0.2 * jaccard + 0.3 * tfidf + 0.5 * word2vec
        else:
            combined = 0.4 * jaccard + 0.6 * tfidf
        
        return float(combined)
    
    def extract_keywords(self, sentence, topn=5):
        words = self._preprocess_text(sentence)
        
        if not words:
            return []
        
        word_counts = Counter(words)
        total_words = len(words)
        
        keywords = []
        for word, count in word_counts.items():
            tf = float(count / total_words)
            keywords.append((word, tf))
        
        keywords.sort(key=lambda x: x[1], reverse=True)
        return keywords[:topn]
    
    def find_similar_sentences(self, target_sentence, candidate_sentences, topn=10):
        results = []
        
        for idx, sentence in enumerate(candidate_sentences):
            similarity = self.calculate_combined_similarity(target_sentence, sentence)
            keywords = self.extract_keywords(sentence, topn=3)
            
            results.append({
                'index': idx,
                'sentence': sentence,
                'similarity': float(round(similarity, 4)),
                'keywords': [kw[0] for kw in keywords]
            })
        
        results.sort(key=lambda x: x['similarity'], reverse=True)
        
        return results[:topn]
    
    def compare_two_sentences(self, sentence1, sentence2):
        word2vec_sim = self.calculate_word2vec_similarity(sentence1, sentence2) if self.model else None
        jaccard_sim = self.calculate_jaccard_similarity(sentence1, sentence2)
        tfidf_sim = self.calculate_tfidf_similarity(sentence1, sentence2)
        combined_sim = self.calculate_combined_similarity(sentence1, sentence2)
        
        keywords1 = self.extract_keywords(sentence1, topn=5)
        keywords2 = self.extract_keywords(sentence2, topn=5)
        
        common_keywords = set([kw[0] for kw in keywords1]) & set([kw[0] for kw in keywords2])
        
        return {
            'word2vec_similarity': float(round(word2vec_sim, 4)) if word2vec_sim is not None else None,
            'jaccard_similarity': float(round(jaccard_sim, 4)),
            'tfidf_similarity': float(round(tfidf_sim, 4)),
            'combined_similarity': float(round(combined_sim, 4)),
            'keywords1': [kw[0] for kw in keywords1],
            'keywords2': [kw[0] for kw in keywords2],
            'common_keywords': list(common_keywords)
        }
