"""
PostgreSQL Database Module for Lao Lottery Predictor
"""

import psycopg2
from psycopg2 import pool
from psycopg2.extras import RealDictCursor
import pandas as pd
from datetime import datetime
import os
from contextlib import contextmanager


class LotteryDatabase:
    def __init__(self, host='localhost', port=5432, database='lottery_db', 
                 user='lottery_user', password='lottery_pass'):
        """Initialize database connection pool"""
        self.connection_pool = None
        self.db_config = {
            'host': host,
            'port': port,
            'database': database,
            'user': user,
            'password': password
        }
        
    def create_pool(self, minconn=1, maxconn=10):
        """Create connection pool"""
        try:
            self.connection_pool = psycopg2.pool.SimpleConnectionPool(
                minconn, maxconn, **self.db_config
            )
            if self.connection_pool:
                print("✅ Database connection pool created successfully")
                return True
        except Exception as e:
            print(f"❌ Error creating connection pool: {e}")
            return False
    
    @contextmanager
    def get_connection(self):
        """Context manager for database connections"""
        conn = None
        try:
            conn = self.connection_pool.getconn()
            yield conn
        finally:
            if conn:
                self.connection_pool.putconn(conn)
    
    def initialize_database(self):
        """Create database tables if they don't exist"""
        create_tables_sql = """
        -- Main lottery results table
        CREATE TABLE IF NOT EXISTS lottery_results (
            id SERIAL PRIMARY KEY,
            year INTEGER NOT NULL,
            month INTEGER NOT NULL,
            month_name VARCHAR(20),
            date INTEGER NOT NULL,
            day VARCHAR(20) NOT NULL,
            lottery_result VARCHAR(10) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            source VARCHAR(20) DEFAULT 'import',
            UNIQUE(year, month, date)
        );
        
        -- Predictions table
        CREATE TABLE IF NOT EXISTS predictions (
            id SERIAL PRIMARY KEY,
            prediction_date TIMESTAMP NOT NULL,
            prediction_type VARCHAR(20) NOT NULL,
            predicted_value VARCHAR(50) NOT NULL,
            animal_id INTEGER,
            animal_name VARCHAR(50),
            variation_used DECIMAL(5, 3),
            model_version VARCHAR(50),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        
        -- Feedback table for learning
        CREATE TABLE IF NOT EXISTS prediction_feedback (
            id SERIAL PRIMARY KEY,
            prediction_id INTEGER REFERENCES predictions(id),
            actual_result VARCHAR(10),
            actual_date DATE,
            feedback_type VARCHAR(20) NOT NULL,
            match_quality VARCHAR(20),
            learning_rate DECIMAL(10, 8),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        
        -- Model performance tracking
        CREATE TABLE IF NOT EXISTS model_performance (
            id SERIAL PRIMARY KEY,
            model_type VARCHAR(20) NOT NULL,
            date DATE NOT NULL,
            total_predictions INTEGER DEFAULT 0,
            exact_matches INTEGER DEFAULT 0,
            animal_matches INTEGER DEFAULT 0,
            partial_matches INTEGER DEFAULT 0,
            misses INTEGER DEFAULT 0,
            accuracy_rate DECIMAL(5, 2),
            learning_rate DECIMAL(10, 8),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        
        -- Create indexes for better performance
        CREATE INDEX IF NOT EXISTS idx_lottery_date ON lottery_results(year, month, date);
        CREATE INDEX IF NOT EXISTS idx_prediction_date ON predictions(prediction_date);
        CREATE INDEX IF NOT EXISTS idx_feedback_date ON prediction_feedback(actual_date);
        """
        
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(create_tables_sql)
                    conn.commit()
            print("✅ Database tables initialized successfully")
            return True
        except Exception as e:
            print(f"❌ Error initializing database: {e}")
            return False
    
    def import_from_csv(self, csv_path):
        """Import lottery results from CSV file"""
        try:
            df = pd.read_csv(csv_path)
            
            # Validate required columns
            required_cols = ['Year', 'Month', 'Month Name', 'Date', 'Day', 'Lottery Result']
            if not all(col in df.columns for col in required_cols):
                return False, "Missing required columns in CSV"
            
            insert_sql = """
            INSERT INTO lottery_results (year, month, month_name, date, day, lottery_result, source)
            VALUES (%s, %s, %s, %s, %s, %s, 'csv_import')
            ON CONFLICT (year, month, date) 
            DO UPDATE SET 
                lottery_result = EXCLUDED.lottery_result,
                month_name = EXCLUDED.month_name,
                day = EXCLUDED.day,
                updated_at = CURRENT_TIMESTAMP
            """
            
            records_imported = 0
            with self.get_connection() as conn:
                with conn.cursor() as cur:
                    for _, row in df.iterrows():
                        # Skip empty results
                        if pd.isna(row['Lottery Result']) or str(row['Lottery Result']).strip() == '':
                            continue
                        
                        cur.execute(insert_sql, (
                            int(row['Year']),
                            int(row['Month']),
                            str(row['Month Name']),
                            int(row['Date']),
                            str(row['Day']),
                            str(row['Lottery Result']).replace('`', '').strip()
                        ))
                        records_imported += 1
                    
                    conn.commit()
            
            return True, f"Successfully imported {records_imported} records"
        
        except Exception as e:
            return False, f"Error importing CSV: {str(e)}"
    
    def export_to_csv(self, output_path, start_date=None, end_date=None):
        """Export lottery results to CSV file"""
        try:
            query = """
            SELECT year, month, month_name, date, day, lottery_result, 
                   created_at, source
            FROM lottery_results
            WHERE 1=1
            """
            params = []
            
            if start_date:
                query += " AND make_date(year, month, date) >= %s"
                params.append(start_date)
            
            if end_date:
                query += " AND make_date(year, month, date) <= %s"
                params.append(end_date)
            
            query += " ORDER BY year, month, date"
            
            with self.get_connection() as conn:
                df = pd.read_sql_query(query, conn, params=params if params else None)
            
            # Format for CSV export
            df_export = df[['year', 'month', 'month_name', 'date', 'day', 'lottery_result']].copy()
            df_export.columns = ['Year', 'Month', 'Month Name', 'Date', 'Day', 'Lottery Result']
            
            df_export.to_csv(output_path, index=False)
            
            return True, f"Successfully exported {len(df_export)} records to {output_path}"
        
        except Exception as e:
            return False, f"Error exporting to CSV: {str(e)}"
    
    def add_lottery_result(self, year, month, date, day, lottery_result, source='manual'):
        """Add a single lottery result"""
        insert_sql = """
        INSERT INTO lottery_results (year, month, date, day, lottery_result, source)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (year, month, date) 
        DO UPDATE SET 
            lottery_result = EXCLUDED.lottery_result,
            day = EXCLUDED.day,
            updated_at = CURRENT_TIMESTAMP,
            source = EXCLUDED.source
        RETURNING id
        """
        
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(insert_sql, (year, month, date, day, lottery_result, source))
                    result_id = cur.fetchone()[0]
                    conn.commit()
            
            return True, result_id
        
        except Exception as e:
            return False, f"Error adding result: {str(e)}"
    
    def get_lottery_results(self, limit=None, start_date=None, end_date=None):
        """Retrieve lottery results from database"""
        query = """
        SELECT id, year, month, month_name, date, day, lottery_result, 
               created_at, source
        FROM lottery_results
        WHERE 1=1
        """
        params = []
        
        if start_date:
            query += " AND make_date(year, month, date) >= %s"
            params.append(start_date)
        
        if end_date:
            query += " AND make_date(year, month, date) <= %s"
            params.append(end_date)
        
        query += " ORDER BY year DESC, month DESC, date DESC"
        
        if limit:
            query += f" LIMIT {limit}"
        
        try:
            with self.get_connection() as conn:
                df = pd.read_sql_query(query, conn, params=params if params else None)
            return df
        
        except Exception as e:
            print(f"Error retrieving results: {e}")
            return pd.DataFrame()
    
    def save_prediction(self, prediction_type, predicted_value, animal_id=None, 
                       animal_name=None, variation_used=None, model_version=None):
        """Save a prediction to database"""
        insert_sql = """
        INSERT INTO predictions (prediction_date, prediction_type, predicted_value, 
                                animal_id, animal_name, variation_used, model_version)
        VALUES (CURRENT_TIMESTAMP, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """
        
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(insert_sql, (
                        prediction_type, predicted_value, animal_id, 
                        animal_name, variation_used, model_version
                    ))
                    prediction_id = cur.fetchone()[0]
                    conn.commit()
            
            return prediction_id
        
        except Exception as e:
            print(f"Error saving prediction: {e}")
            return None
    
    def save_feedback(self, prediction_id, actual_result, actual_date, 
                     feedback_type, match_quality, learning_rate):
        """Save prediction feedback"""
        insert_sql = """
        INSERT INTO prediction_feedback 
        (prediction_id, actual_result, actual_date, feedback_type, match_quality, learning_rate)
        VALUES (%s, %s, %s, %s, %s, %s)
        RETURNING id
        """
        
        try:
            with self.get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(insert_sql, (
                        prediction_id, actual_result, actual_date, 
                        feedback_type, match_quality, learning_rate
                    ))
                    feedback_id = cur.fetchone()[0]
                    conn.commit()
            
            return feedback_id
        
        except Exception as e:
            print(f"Error saving feedback: {e}")
            return None
    
    def compare_prediction_with_result(self, prediction_value, result_date):
        """Compare a prediction with actual result for a specific date"""
        query = """
        SELECT lottery_result, year, month, date, day
        FROM lottery_results
        WHERE make_date(year, month, date) = %s
        """
        
        try:
            with self.get_connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute(query, (result_date,))
                    result = cur.fetchone()
            
            if not result:
                return None, "No result found for this date"
            
            actual_result = str(result['lottery_result'])
            
            # Compare based on prediction type
            comparison = {
                'actual_result': actual_result,
                'predicted_value': prediction_value,
                'date': result_date,
                'match': False,
                'match_type': 'none'
            }
            
            # Check for exact match
            if prediction_value == actual_result:
                comparison['match'] = True
                comparison['match_type'] = 'exact'
            # Check last 2 digits match (for animal prediction)
            elif len(prediction_value) == 2 and len(actual_result) >= 2:
                if prediction_value == actual_result[-2:]:
                    comparison['match'] = True
                    comparison['match_type'] = 'last_two_digits'
            
            return comparison, None
        
        except Exception as e:
            return None, f"Error comparing: {str(e)}"
    
    def get_statistics(self, days=30):
        """Get statistics for the last N days"""
        query = """
        SELECT 
            COUNT(*) as total_results,
            MIN(make_date(year, month, date)) as earliest_date,
            MAX(make_date(year, month, date)) as latest_date,
            COUNT(DISTINCT year) as years_covered
        FROM lottery_results
        WHERE make_date(year, month, date) >= CURRENT_DATE - INTERVAL '%s days'
        """
        
        try:
            with self.get_connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute(query, (days,))
                    stats = cur.fetchone()
            
            return dict(stats) if stats else {}
        
        except Exception as e:
            print(f"Error getting statistics: {e}")
            return {}
    
    def close_pool(self):
        """Close all connections in the pool"""
        if self.connection_pool:
            self.connection_pool.closeall()
            print("✅ Database connection pool closed")


# Database configuration from environment variables
def get_db_config():
    """Get database configuration from environment variables"""
    return {
        'host': os.getenv('DB_HOST', 'localhost'),
        'port': int(os.getenv('DB_PORT', 5432)),
        'database': os.getenv('DB_NAME', 'lottery_db'),
        'user': os.getenv('DB_USER', 'lottery_user'),
        'password': os.getenv('DB_PASSWORD', 'lottery_pass')
    }


if __name__ == "__main__":
    # Test database connection
    config = get_db_config()
    db = LotteryDatabase(**config)
    
    if db.create_pool():
        if db.initialize_database():
            print("✅ Database setup complete")
            
            # Test statistics
            stats = db.get_statistics(30)
            print(f"📊 Statistics: {stats}")
        
        db.close_pool()
